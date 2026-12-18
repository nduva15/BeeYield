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
 * 13. WhatsAppHubView.tsx (+ messaging sub-panels & messagingUtils.tsx)
 */
export const KAMUSI_DIAGNOSTICS_AI: SwahiliKamusiModule = {
  phrases: {
    // ── Shared & Common Actions / Badges ──────────────────────────────────
    "Hive": "Mzinga",
    "Unlinked Hive": "Mzinga Haujaunganishwa",
    "Active Hive": "Mzinga Hai",
    "Primary Hive": "Mzinga Mkuu",
    "Unlabelled hive": "Mzinga usio na jina",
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
    "Verified (Local)": "Imethibitishwa (Simuni)",
    "Pending": "Inasubiri",
    "Sync Now": "Sawazisha Sasa",
    "Online": "Mtandaoni",
    "Offline Mode": "Bila Mtandao",
    "Just now": "Hivi punde",
    "N/A": "Haipatikani",
    "None": "Hakuna",
    "Detected": "Imeonekana",
    "Healthy": "Afya Njema",
    "Queenless": "Hakuna Malkia",
    "Swarming": "Nyuki Wanahama",
    "Stressed": "Kuna Msongo",
    "Inconclusive": "Haiko Wazi",
    "Critical": "Hatari Kubwa",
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
      "Kupe wa Varroa, mabawa yaliyopinda, nyuki wabeba chavua, nyigu, afya ya mabuu na shughuli mlangoni",
    "ML API Offline / Local Fallback": "Huduma ya AI Haiko Mtandaoni / Inatumia Simu",
    "Frame & Hive Scanner": "Kagua Sega na Mzinga",
    "BeeImage Crop Classifier": "Chunguza Nyuki Mmoja",
    "Entrance Video Tracker": "Fuatilia Mlango wa Mzinga",
    "Upload Bee or Brood Frame Photo": "Pakia Picha ya Nyuki au Sega la Mabuu",
    "Dots + Boxes": "Nukta + Visanduku",
    "Dots Only": "Nukta Pekee",
    "Click to choose a bee, entrance, or brood frame photo":
      "Bonyeza kuchagua picha ya nyuki, mlango wa mzinga, au sega la mabuu",
    "Supports JPG, PNG, WebP up to 15 MB": "Inakubali picha (JPG, PNG, WebP) hadi MB 15",
    "Capture & Analyze Photo with Camera": "Piga Picha na Uchambue",
    "All Apiaries (Optional)": "Mashamba Yote (Hiari)",
    "Link to Hive (Optional)": "Chagua Mzinga (Hiari)",
    "Confidence Threshold": "Kiwango cha Uhakika",
    "IoU Overlap": "Kiwango cha Mwingiliano",
    "Full Pipeline (YOLO + Health Classifier)": "Uchambuzi Kamili (Utambuzi + Afya)",
    "Detection Only (YOLO)": "Tambua Nyuki na Wadudu Pekee",
    "Whole-Image Health Only": "Afya ya Picha Nzima Pekee",
    "4-View TTA (Higher Accuracy)": "Ukaguzi wa Pande 4 (Usahihi Zaidi)",
    "Running CV Pipeline...": "Inachambua picha...",
    "Analyze Hive Photo": "Chambua Picha",
    "Failed to analyze image. You can queue this photo offline and retry later.":
      "Imeshindwa kuchambua picha sasa. Unaweza kuihifadhi kwenye simu na ujaribu tena baadaye.",
    "Save Photo to Offline Queue": "Hifadhi Bila Mtandao",
    "Export Phase 2 JSONL": "Pakua Data ya Mafunzo",
    "Optional COLOSS 300-bee wash mites": "Hiari: Idadi ya kupe (kipimo cha nyuki 300)",
    "Recent Hive Scan History": "Ukaguzi wa Picha wa Hivi Karibuni",
    "Actionable Beekeeping Recommendations": "Hatua za Kuchukua Mzingani",
    "Color-coded dot markers for bees, hive & diseases will appear here":
      "Alama za rangi zinazoonyesha nyuki, mzinga na magonjwa zitaonekana hapa",
    "Ceba AI Vision Copilot": "Msaidizi wa Picha (Ceba AI)",
    "Open Full Ceba AI Chat →": "Fungua Mazungumzo na Ceba AI →",
    "Ask Ceba AI about these colored dots, Varroa treatment, or colony state...":
      "Uliza Ceba AI kuhusu alama hizi za rangi, tiba ya kupe wa Varroa, au hali ya nyuki wako...",
    "Health Score": "Afya ya Mzinga",
    "Detections": "Vilivyoonekana",
    "Latency": "Muda wa Uchambuzi",
    "Disease & Pest Indicators": "Dalili za Magonjwa na Wadudu",
    "No Varroa, DWV, wasp, or brood disease indicators triggered above threshold.":
      "Hakuna dalili za kupe wa Varroa, mabawa yaliyopinda, nyigu, au magonjwa ya mabuu zilizozidi kiwango cha tahadhari.",
    "Single-Bee Health Classifier (BeeImage)": "Uchunguzi wa Afya ya Nyuki Mmoja",
    "Best for close-up single-bee photos. Uses EfficientNetV2 / Swin / MobileNetV3 trained with class weighting and 4-view Test-Time Augmentation.":
      "Bora kwa picha ya karibu ya nyuki mmoja. AI hukagua picha kutoka pande 4 ili kutoa matokeo sahihi zaidi.",
    "Upload single-bee crop": "Pakia picha ya karibu ya nyuki",
    "Bee crop preview": "Mwonekano wa picha ya nyuki",
    "Enable 4-View Test-Time Augmentation (TTA)": "Washa Ukaguzi wa Pande 4 (Usahihi Zaidi)",
    "Generate Grad-CAM Visual Explanation Heatmap": "Onyesha Ramani ya Rangi (Sehemu Iliyokaguliwa)",
    "Classifying...": "Inachunguza...",
    "Classify Bee Health": "Chunguza Afya ya Nyuki",
    "Crop classification failed. Check that services/ml-api is reachable.":
      "Uchunguzi wa picha umeshindwa. Tafadhali hakikisha mtandao na huduma ya AI zinafanya kazi.",
    "Class Confidence Breakdown": "Asilimia ya Uhakika kwa Kila Hali",
    "Top Prediction": "Matokeo Makuu",
    "Grad-CAM Attention Overlay": "Sehemu Ilipoangazia AI",
    "Grad-CAM explanation heatmap": "Ramani ya rangi ya sehemu iliyokaguliwa",
    "Upload a bee image and run classification to inspect per-class probabilities.":
      "Pakia picha ya nyuki kisha bonyeza kuchunguza ili kuona uwezekano wa kila hali ya afya.",
    "BeeTrack v2.0 Scientific Entrance Tracker": "Kifuatiliaji cha Mlango wa Mzinga",
    "Extracts a contiguous Nyquist-rate burst (12–20 FPS) and runs ByteTrack + 8-state Kalman tracking with a hysteresis Virtual Entrance Gate to measure IN/OUT flux, Pollen Foraging Ratio (PFR), tortuosity, and k-of-n pest alerts.":
      "Huchukua video fupi mlangoni na kuhesabu nyuki wanaoingia na kutoka, asilimia ya wanaobeba chavua, mwendo wao wa kuruka, na tahadhari za wadudu wavamizi.",
    "Upload hive-entrance clip (.mp4 / .webm)": "Pakia video fupi ya mlango wa mzinga",
    "Burst FPS": "Kasi ya Picha",
    "Burst Window": "Muda wa Kurekodi",
    "Virtual Entrance Gate": "Mstari wa Kuhesabu Mlangoni",
    "IN = Top (↑)": "NDANI = Juu (↑)",
    "IN = Bottom (↓)": "NDANI = Chini (↓)",
    "IN = Left (←)": "NDANI = Kushoto (←)",
    "IN = Right (→)": "NDANI = Kulia (→)",
    "Gate Position": "Mahali pa Mstari",
    "Entrance gate alignment preview": "Mwonekano wa mstari wa kuhesabu mlangoni",
    "IN: TOP": "NDANI: JUU",
    "IN: BOTTOM": "NDANI: CHINI",
    "IN: LEFT": "NDANI: KUSHOTO",
    "IN: RIGHT": "NDANI: KULIA",
    "Track Video Clip": "Chambua Video",
    "Stop Cam": "Zima Kamera",
    "Live Cam": "Kamera",
    "Capture & Track Live Entrance Burst": "Rekodi na Uhesabu Nyuki Mlangoni",
    "Could not decode video file.": "Imeshindwa kufungua faili hii ya video.",
    "Canvas 2D context unavailable.": "Mfumo wa kuonyesha picha haupatikani kwenye kifaa hiki.",
    "Could not decode video preview.": "Imeshindwa kuonyesha video hii.",
    "Video is shorter than 1.0s — record at least 3-5 seconds at >=15 FPS for valid IN/OUT flux.":
      "Video ni fupi sana (chini ya sekunde 1) — tafadhali rekodi angalau sekunde 3–5 ili kuhesabu vizuri nyuki wanaoingia na kutoka.",
    "No frames could be extracted from video.": "Hakuna picha zilizopatikana kwenye video hii.",
    "Entrance tracking failed.": "Ufuatiliaji wa mlango wa mzinga umeshindwa.",
    "Camera permission denied or no camera available.": "Ruhusa ya kamera imekataliwa au simu haina kamera.",
    "Canvas unavailable.": "Mfumo wa picha haupatikani kwenye kifaa hiki.",
    "Live burst tracking failed.": "Ufuatiliaji wa kamera mubashara umeshindwa.",
    "Entrance Tracking Telemetry": "Matokeo ya Shughuli Mlangoni",
    "IN Flux": "Wanaoingia",
    "OUT Flux": "Wanaotoka",
    "Pollen Ratio (PFR)": "Wabeba Chavua",
    "Confirmed Tracks": "Nyuki Waliofuatiliwa",
    "Varroa (k-of-n)": "Kupe wa Varroa",
    "DWV (k-of-n)": "Mabawa Yaliyopinda",
    "Wasp Invaders": "Nyigu Wavamizi",
    "Avg Health Score": "Wastani wa Afya",
    "Frame": "Fremu",
    "Upload a hive-entrance video or capture a live camera burst to track bee activity and pest alerts.":
      "Pakia video fupi ya mlango wa mzinga au rekodi moja kwa moja kwa kamera ili kufuatilia nyuki wako na kuona wadudu wavamizi.",
    "healthy": "afya njema",
    "healthy (pollen)": "afya njema (chavua)",
    "varroa": "kupe wa varroa",
    "varroa mite": "kupe wa varroa",
    "varroa / shb": "kupe wa varroa / mdudu wa mzinga",
    "varroa / shb (early)": "kupe wa varroa / mdudu wa mzinga (hatua ya awali)",
    "deformed wing (dwv)": "mabawa yaliyopinda",
    "wasp / hornet invader": "uvamizi wa nyigu / dondora",
    "ant intrusion": "uvamizi wa siafu",
    "robbing behavior": "wizi wa asali",
    "missing queen indicator": "dalili ya kukosa malkia",

    // ── 2. BeeVisionDotCanvas.tsx & comb-cell-dot-overlay.ts ──────────────
    "Healthy / Pollen Bee": "Nyuki Mwenye Afya / Mwenye Chavua",
    "Varroa / Foulbrood / Robbing": "Kupe wa Varroa / Kuoza Mabuu / Wizi",
    "Deformed Wing (DWV) / SHB": "Mabawa Yaliyopinda / Mdudu wa Mzinga",
    "Ants / Colony Stress": "Siafu / Msongo wa Nyuki",
    "Queenless / Brood Issue": "Hakuna Malkia / Shida ya Mabuu",
    "Detected Bee / Target": "Nyuki / Kitu Kilichoonekana",
    "Uncertain (<75% conf)": "Uhakika Mdogo (<75%)",
    "Capped Honey / Nectar": "Asali Iliyofunikwa / Mbochi",
    "Honey": "Asali",
    "Capped Worker Brood": "Mabuu ya Wafanyakazi Yaliyofunikwa",
    "Capped Brood": "Mabuu Yaliyofunikwa",
    "Open Larvae": "Mabuu Wazi",
    "Larvae": "Mabuu",
    "Eggs / Young Brood": "Mayai / Mabuu Machanga",
    "Eggs": "Mayai",
    "Pollen / Bee Bread": "Chavua / Mkate wa Nyuki",
    "Pollen": "Chavua",
    "Empty Cell": "Seli Tupu",
    "Empty": "Tupu",
    "Uncapped / Suspect Cell": "Seli Wazi / Yenye Shaka",
    "Suspect": "Yenye Shaka",
    "No localized object boxes returned (custom YOLO detector weights not mounted or no targets above threshold) — zero simulated dots drawn.":
      "Hakuna alama zilizopatikana kwenye picha hii (hakuna lengo lililovuka kiwango cha uhakika) — hakuna nukta za kubahatisha zilizochorwa.",
    "Scientific Abstention: epistemic uncertainty exceeded selective-prediction threshold. Diagnosis withheld.":
      "Uhakika ni mdogo sana kutoa uamuzi sahihi. Tafadhali piga picha nyingine iliyo wazi zaidi au kagua mzinga moja kwa moja.",
    "Optical Gate: PASS": "Ubora wa Picha: SAFI",
    "Optical Gate: WARN": "Ubora wa Picha: WASTANI",
    "Optical Gate: N/A": "Ubora wa Picha: HAIPATIKANI",
    "COLOSS Tier:": "Kiwango cha Kupe:",

    // ── 3. PhotoTriageView.tsx & beevision-offline-db.ts ──────────────────
    "Image Analysis (v3.0)": "Uchambuzi wa Picha",
    "PRD-01 Optical Gate, SAHI Mite Cropper & Brood Solidity Framing":
      "Ukaguzi wa ubora wa picha, ukuzaji wa kupe wa Varroa na uthabiti wa mabuu",
    "Capture or Upload Comb / Crop Photo": "Piga au Pakia Picha ya Sega au Shamba",
    "Upload from Device": "Pakia Kutoka Simuni",
    "Take Photo": "Piga Picha",
    "Upload Photo": "Pakia Picha",
    "Run SAHI Comb & Brood Analysis": "Chambua Sega na Mabuu kwa Karibu",
    "Running SAHI tiled inference...": "Inakagua kila sehemu ya picha kwa karibu...",
    "Optical Quality & OOD Gate": "Ubora wa Picha na Uhakika wa Sega",
    "Tenengrad Sharpness": "Ukali wa Picha",
    "Glare / Shadow Clip": "Mwanga Mkali / Kivuli",
    "Bee/Comb OOD": "Uhakika wa Nyuki/Sega",
    "Optimal — Alert Eligible": "Safi Kabisa — Tayari kwa Uchambuzi",
    "Fair — Advisory Only": "Wastani — Kwa Ushauri Pekee",
    "Rejected — Re-Shoot Required": "Haifai — Piga Picha Tena",
    "POLLINATORS ACTIVE — DO NOT SPRAY": "NYUKI WAPO SHAMBANI — USINYUNYIZE DAWA",
    "Beneficial honeybees or stingless bees detected above the 0.45 safety interlock floor. Delay pesticide application until foraging ceases at dusk.":
      "Nyuki wa asali au nyuki wasiouma wameonekana wakitafuta chakula. USINYUNYIZE dawa sasa — subiri hadi jioni nyuki watakaporudi mzingani.",
    "SAHI Boxes": "Sehemu Zilizokaguliwa",
    "128×128 px Native Mite Crop Verification": "Kagua Picha Zilizokuzwa za Kupe",
    "Inspect full-resolution bee crops to separate real phoretic Varroa mites from dark propolis specks.":
      "Angalia picha za karibu za nyuki ili kutofautisha kupe halisi wa Varroa na madoa meusi ya gundi ya nyuki.",
    "Capped-Brood Solidity Biometrics": "Uthabiti wa Mabuu Yaliyofunikwa",
    "Scientific Guardrail: Do NOT requeen from a single comb photo. East African A. m. scutellata hygienically uncaps stressed brood at high rates — confirm with Edge Sound v5.0 & ApiSense TI.":
      "Tahadhari Muhimu: USIBADILISHE malkia kwa kutegemea picha moja tu ya sega. Nyuki wa Afrika Mashariki hujisafisha kwa kufunua seli za mabuu zenye shida — thibitisha kwanza kwa uchambuzi wa sauti na ukaguzi wa mzinga.",
    "1-Tap Farmer Ground-Truth Verification (Offline Ready)":
      "Thibitisha Ulichokiona (Hufanya Kazi Bila Mtandao)",
    "Optional: COLOSS 300-bee alcohol/soap wash count":
      "Hiari: Idadi ya kupe (kipimo cha nyuki 300 kwa pombe/sabuni)",
    "e.g. 6": "mfano: 6",
    "Queen or fresh single eggs seen during inspection":
      "Malkia au mayai mapya ya moja moja yameonekana nilipokagua",
    "Saved to offline IndexedDB — will auto-sync when 3G returns.":
      "Imehifadhiwa kwenye simu yako — itatumwa kiotomatiki mtandao ukirudi.",
    "Ground-truth verification synced for Kenyan hive fine-tuning.":
      "Asante! Uthibitisho wako umetumwa kusaidia kuboresha usahihi wa AI kwa mizinga ya Kenya.",
    "pending offline sync": "zinasubiri mtandao",
    "No hive entrance, bees, or brood comb detected — frame the comb directly at 15–25 cm.":
      "Hakuna mlango wa mzinga, nyuki, au sega lililoonekana — elekeza kamera moja kwa moja kwenye sega ukiwa umbali wa sm 15–25.",
    "Too much glare on wet nectar — angle the frame 30° away from direct noon sun.":
      "Mwanga wa jua umezidi kwenye mbochi (nekta) mbichi — geuza sega kidogo mbali na jua la moja kwa moja.",
    "Frame too dark in deep comb shadow — move to indirect daylight without using harsh flash.":
      "Picha ina giza mno — sogeza sega kwenye mwanga mzuri wa mchana bila kutumia tochi kali.",
    "Image is blurry — hold phone steady at 15–25 cm perpendicular to the comb and tap to focus.":
      "Picha ina ukungu — shika simu yako imara umbali wa sm 15–25 mbele ya sega kisha gusa skrini ilenge vizuri.",
    "Optimal focus and indirect lighting — ready for full SAHI Varroa and brood analysis.":
      "Picha ni safi na mwanga ni mzuri — tayari kwa uchambuzi kamili wa kupe wa Varroa na mabuu.",
    "Fair optical quality — advisory output enabled; automated alerts require multi-frame or audio confirmation.":
      "Ubora wa picha ni wa wastani — utapata ushauri wa awali pekee; kwa tahadhari kamili, piga picha za masega mengine au rekodi sauti ya mzinga.",
    "Egg dots disabled at full-frame distance (cell-wall parallax hides eggs). Take a macro close-up at 8-14 cm straight above uncapped cells to detect eggs.":
      "Mayai hayawezi kuonekana kwa mbali kwa sababu kuta za seli huyaficha. Sogea karibu sana (sm 8–14) moja kwa moja juu ya seli wazi ili kuona mayai.",
    "15–25 cm · Indirect daylight · Zero-upload Optical Gate runs locally":
      "sm 15–25 · Mwanga mzuri wa mchana · Ukaguzi wa ubora wa picha hufanyika kwenye simu yako",
    "Queen Spotter & Queen Cells": "Malkia na Seli za Malkia",
    "Not Visible in Frame": "Haonekani Kwenye Sega Hili",
    "Queen Cells": "Seli za Malkia",
    "Frame Bee Count & Density": "Idadi na Msongamano wa Nyuki",
    "visible bees": "nyuki wanaoonekana",
    "Workers": "Wafanyakazi",
    "Drones": "Madume",
    "Comb Coverage": "Ufunikaji wa Sega",
    "Varroa": "Kupe wa Varroa",
    "Worker Bee": "Nyuki Mfanyakazi",
    "Drone Bee": "Nyuki Dume",
    "Queen Bee": "Malkia",
    "Queen Cell": "Seli ya Malkia",
    "Hive Pest (SHB/Ant/Wasp)": "Mdudu Mvamizi (Siafu/Nyigu/Mdudu wa Mzinga)",
    "Varroa Mite (Verify Crop)": "Kupe wa Varroa (Kagua Picha)",
    "Could not decode image.": "Imeshindwa kufungua picha hii.",
    "2D canvas context unavailable.": "Mfumo wa kuonyesha picha haupatikani kwenye kifaa hiki.",
    "Network error — optical gate passed locally, retry SAHI upload when 3G returns.":
      "Hakuna mtandao — picha ni safi na imehifadhiwa kwenye simu; jaribu tena kuichambua mtandao ukirudi.",
    "Screening aid only: BeeVision and Edge Sound do not replace confirmatory physical diagnostics (COLOSS 300-bee alcohol/soap wash for Varroa treatment thresholds, matchstick ropiness/microscopy for AFB/EFB, or refractometer <18.5% honey moisture testing).":
      "Uchunguzi wa awali pekee: BeeVision na uchambuzi wa sauti hazichukui nafasi ya vipimo halisi shambani (kipimo cha nyuki 300 kwa pombe au sabuni kubaini muda wa kutibu kupe wa Varroa, kipimo cha kijiti kwa ugonjwa wa kuoza mabuu, au kipima unyevu cha asali chini ya 18.5%).",
    "Hive comb capture": "Picha ya sega la mzinga",

    // ── 4. FrameSensePanel.tsx & framesense-engine.ts ─────────────────────
    "BeeYield FrameSense — 4-Layer Comb, Cell-Dot & Bee Census":
      "FrameSense — Uchambuzi wa Tabaka 4 za Sega na Nyuki",
    "AI Fused": "Imeunganishwa na AI",
    "Surface-area proportions summing to 100% (including striped Unread area) — Liebefeld & COLOSS BEEBOOK standard.":
      "Mgawanyo wa eneo la sega unaojumlisha 100% (ikiwemo sehemu isiyoonekana wazi) — kwa viwango vya kimataifa vya ufugaji nyuki.",
    "Running AI...": "Inachambua kwa AI...",
    "Enhance with AI": "Boresha kwa AI",
    "4-Layer Grid": "Tabaka 4",
    "Retake Frame": "Piga Picha Tena",
    "Eggs present (<3d)": "Mayai yapo (<siku 3)",
    "Brood present": "Mabuu yapo",
    "Drone brood": "Mabuu ya madume",
    "Reserves present": "Asali na chavua zipo",
    "Queen cells (swarm risk)": "Seli za malkia (hatari ya kuhama)",
    "1 Comb found": "1. Sega limeonekana",
    "1 No comb": "1. Hakuna sega",
    "3 Queen cells: none": "3. Seli za malkia: hakuna",
    "comb": "sega",
    "cells": "seli",
    "queen": "malkia",
    "bees": "nyuki",
    "queen cell": "seli ya malkia",
    "queen cup": "kikombe cha malkia",
    "worker": "mfanyakazi",
    "drone": "dume",
    "Comb Surface Area Breakdown (100%)": "Mgawanyo wa Eneo la Sega (100%)",
    "Eggs (<3 days)": "Mayai Mapya (<siku 3)",
    "Drone Brood": "Mabuu ya Madume",
    "Capped Honey": "Asali Iliyofunikwa",
    "Open Nectar": "Mbochi (Nekta) Wazi",
    "Bee Bread / Pollen": "Mkate wa Nyuki / Chavua",
    "Empty Comb": "Seli Tupu",
    "Queen": "Malkia",
    "FrameSense AI:": "FrameSense AI:",
    "Quick Inspection (1 Central Frame)": "Ukaguzi wa Haraka (Sega 1 la Kati)",
    "Complete Inspection (3 Frames)": "Ukaguzi Kamili (Masega 3)",
    "Add Side to Inspection": "Ongeza Upande wa Sega",
    "Save to Hive Timeline": "Hifadhi Kwenye Historia",
    "Pollination Certificate (PDF)": "Cheti cha Uchavushaji (PDF)",
    "Saved to Supabase": "Imehifadhiwa mtandaoni",
    "Saved offline": "Imehifadhiwa simuni (bila mtandao)",

    // ── 5. FrameSenseDotOverlay.tsx ───────────────────────────────────────
    "Threats": "Hatari",
    "Bees": "Nyuki",
    "Brood & Eggs": "Mabuu na Mayai",
    "Stores": "Hifadhi",
    "Overlay": "Alama",
    "Clean Dots": "Nukta Safi",
    "Cell Boxes": "Visanduku",
    "Min Conf": "Uhakika",
    "Parallax-safe egg cone (central 60%)": "Eneo la kati la kuona mayai (60%)",
    "Scale uncalibrated": "Kipimo hakijarekebishwa",
    "Visible Bees": "Nyuki Wanaoonekana",
    "Spotted": "Ameonekana",
    "Not in frame": "Hayupo pichani",
    "Move closer (10 cm)": "Sogea karibu (sm 10)",
    "None in cone": "Hayakuonekana katikati",
    "Healthy Brood": "Mabuu Yenye Afya",
    "Varroa Dots": "Nukta za Varroa",
    "Tap any marker to inspect its native 128×128 px crop and verify.":
      "Gusa alama yoyote ili kuona picha yake ya karibu na kuthibitisha.",
    "128×128 px Native Verification Crop": "Picha ya Karibu ya Uthibitishaji",
    "Calibrated Confidence": "Kiwango cha Uhakika",
    "Correct": "Sahihi",
    "Wrong (False Positive)": "Si Sahihi",
    "Marked Correct — queued for Kenyan hive dataset":
      "Umeweka Sahihi — asante kwa kusaidia kuboresha AI ya mizinga ya Kenya",
    "Marked Wrong — queued as hard negative":
      "Umeweka Si Sahihi — itasaidia AI kuepuka kosa hili baadaye",
    "Requires physical field confirmation": "Kagua mzinga moja kwa moja kuthibitisha",
    "Resolution-gated off at current distance:": "Haziwezi kuonekana kwa umbali huu wa kamera:",
    "Overlay view mode": "Mwonekano wa alama",
    "Close dot inspector": "Funga picha ya karibu",
    "FrameSense analyzed comb": "Sega lililochambuliwa na FrameSense",
    "FrameSense spatial dot overlay": "Alama za FrameSense kwenye sega",

    // ── 6. SoundAnalysis.tsx & bee-sound-model.ts ─────────────────────────
    "Sound Analysis": "Uchambuzi wa Sauti",
    "On-device bee-sound health & disease detection":
      "Tambua afya ya nyuki wako kwa kusikiliza sauti ya mzinga kwenye simu yako",
    "Hive binding": "Chagua Mzinga",
    "Select from hives": "Chagua mzinga wako",
    "Custom code": "Weka namba ya mzinga",
    "Select user hive": "Chagua mzinga",
    "BY-H001 (Default)": "BY-H001 (Mzinga wa Mfano)",
    "+ Enter custom hive code...": "+ Andika namba ya mzinga...",
    "Enter hive code (e.g. BY-H001)": "Andika namba ya mzinga (mfano: BY-H001)",
    "Analysing off-thread…": "Inachambua sauti ya nyuki…",
    "Scan complete": "Uchambuzi umekamilika",
    "Scanner standby": "Tayari kurekodi",
    "Syncing…": "Inasawazisha…",
    "Record sample": "Rekodi Sauti",
    "Stop & analyse": "Simamisha na Uchambue",
    "Upload audio": "Pakia Sauti",
    "Upload hive audio": "Pakia sauti ya mzinga",
    "Running DSP chain…": "Inachambua mawimbi ya sauti…",
    "Record 10–30 s at the hive entrance with the phone 10 cm from the flight board. Zero-phase 100 Hz–8 kHz bandpass, STFT (1024/256) Welch PSD, YIN harmonic pitch & HNR, and harmonic overtone-verified queen piping (tooting vs. quacking).":
      "Rekodi kwa sekunde 10–30 kwenye mlango wa mzinga simu ikiwa umbali wa sm 10 kutoka ubao wa kutua. Mfumo huchuja kelele za nje, hupima mvumo wa mabawa ya nyuki, na hutambua mlio wa malkia.",
    "Inconclusive scan — classification abstained": "Sauti haiko wazi — tafadhali rekodi tena",
    "Recording quality advisory": "Ushauri wa kuboresha rekodi",
    "Low signal-to-noise ratio or clipping detected. Re-record 10 cm from the flight board.":
      "Kulikuwa na kelele nyingi au sauti ilikatika. Rekodi tena ukiwa umbali wa sm 10 kutoka mlango wa mzinga katika hali tulivu.",
    "Health state": "Hali ya Afya",
    "Queen piping": "Mlio wa Malkia",
    "YIN Pitch (f0)": "Kasi ya Mvumo",
    "Signal quality": "Ubora wa Sauti",
    "good": "nzuri",
    "fair": "wastani",
    "poor": "dhaifu",
    "GOOD": "NZURI",
    "FAIR": "WASTANI",
    "POOR": "DHAIFU",
    "Diurnal ±3h matched": "Imelinganishwa na saa hizi za siku",
    "Welch PSD spectral signature (100 Hz – 8 kHz)": "Mchoro wa Mawimbi ya Sauti (100 Hz – 8 kHz)",
    "Spectral centroid": "Kiwango cha Kati cha Sauti",
    "Spectral rolloff (85%)": "Kikomo cha Sauti za Juu (85%)",
    "Spectral flatness / entropy": "Usafi dhidi ya Kelele",
    "YIN harmonicity / HNR": "Uwazi wa Mvumo wa Nyuki",
    "OSBH 500/250 Hz ratio": "Dalili ya Kukosa Malkia (Sauti)",
    "Clipping / Defensive hissing": "Kukatika kwa Sauti / Mzomeo wa Hasira",
    "Bioacoustic findings & inspection advisories": "Matokeo ya Sauti na Ushauri wa Ukaguzi",
    "Peer-reviewed acoustic markers separated from physical-inspection advisories":
      "Matokeo yaliyothibitishwa kwa sauti yamewekwa kando na yale yanayohitaji ukaguzi wa macho",
    "Validated acoustic": "Imethibitishwa kwa sauti",
    "Correlative — physical check required": "Dalili ya awali — kagua mzinga kwa macho",
    "Scan notes": "Maelezo ya Ukaguzi",
    "Recorded 08:40, hive was inspected 3 days ago…": "Mfano: Imerekodiwa saa 2:40 asubuhi, mzinga ulikaguliwa siku 3 zilizopita…",
    "AI pathology report": "Ripoti ya AI ya Afya ya Mzinga",
    "Archive scan": "Hifadhi Matokeo",
    "Download PDF report": "Pakua Ripoti (PDF)",
    "Scan archive": "Historia ya Sauti",
    "No archived scans yet.": "Hujachambua sauti ya mzinga bado.",
    "piping": "mlio wa malkia",
    "Delete scan": "Futa rekodi",
    "Model card & how the confidence score is computed": "Jinsi uchambuzi na uhakika wa sauti unavyofanya kazi",
    "Model": "Mfumo wa AI",
    "Version": "Toleo",
    "Runs on": "Mahali inapofanya kazi",
    "Feature dimensions": "Vipimo vya Sauti",
    "States": "Hali Zinazotambuliwa",
    "Noise gate": "Kichujio cha Kelele",
    "Signal pipeline:": "Hatua za Uchambuzi:",
    "Training corpora": "Data Iliyofundisha AI",
    "Confidence": "Uhakika",
    "Recording inconclusive — see quality guidance": "Sauti haiko wazi — soma ushauri wa kurekodi vizuri",
    "Could not decode this audio": "Imeshindwa kufungua faili hii ya sauti",
    "Microphone permission denied": "Ruhusa ya kipaza sauti imekataliwa",
    "No microphone detected on this device": "Hakuna kipaza sauti kwenye kifaa hiki",
    "Could not start audio recorder on this browser": "Imeshindwa kuanza kurekodi sauti kwenye simu hii",
    "Offline: scan saved locally and queued for automatic cloud sync":
      "Bila mtandao: matokeo yamehifadhiwa kwenye simu na yatatumwa kiotomatiki mtandao ukirudi",
    "Network unavailable — scan queued offline and will auto-sync":
      "Hakuna mtandao — matokeo yamehifadhiwa kwenye simu na yatatumwa kiotomatiki baadaye",
    "Scan archived": "Matokeo yamehifadhiwa",
    "Still offline — queued items will sync automatically":
      "Bado hakuna mtandao — kumbukumbu zako zitatumwa kiotomatiki mtandao ukirudi",
    "Not detected": "Haijaonekana",
    "Bioacoustics can reliably screen colony states (queenlessness, swarm piping, agitation, fanning). It CANNOT directly diagnose AFB, EFB, Nosemosis, or Chalkbrood — physical brood inspection and mite washes remain mandatory.":
      "Sauti ya mzinga hutambua vizuri hali ya kundi (kukosa malkia, maandalizi ya kuhama, hasira, au kupunga hewa). HAIWEZI kuthibitisha moja kwa moja magonjwa ya mabuu (kama kuoza mabuu au kuvu) — bado unahitaji kufungua mzinga na kukagua masega na kupe.",
    "Confidence = bee-weighted probability of the winning state across quality-gated STFT windows, paired with SNR & abstention checks.":
      "Uhakika hupimwa kutokana na nguvu na uwazi wa sauti halisi ya nyuki kwenye rekodi yako, baada ya kuchuja kelele za nje.",
    "Good quality + above 70% — clear acoustic signature; verify against the hive's longitudinal baseline and physical check.":
      "Ubora mzuri na uhakika zaidi ya 70% — sauti iko wazi; linganisha na hali ya kawaida ya mzinga huu na ukague mzinga kwa macho.",
    "45–70% or Fair quality — indicative only; re-record 20–30 s at the hive entrance in calm weather.":
      "Uhakika 45–70% au ubora wa wastani — ni dalili ya awali pekee; rekodi tena kwa sekunde 20–30 mlangoni wakati hakuna upepo.",
    "Inconclusive or Poor quality — clip had low SNR, clipping, mains hum, or predominantly non-bee audio; discard and re-record.":
      "Haiko wazi au ubora dhaifu — kulikuwa na kelele nyingi, sauti kukatika, mvumo wa umeme, au sauti za nje; futa na urekodi tena.",
    "On-device (browser Web Audio + STFT/YIN DSP) & synced Python backend":
      "Moja kwa moja kwenye simu yako (na husawazishwa mtandaoni ukipata mtandao)",

    // ── 7. AcousticV3Extensions.tsx & bee-sound-ceba.ts ───────────────────
    "A. m. scutellata (East Africa)": "Nyuki wa Afrika Mashariki (A. m. scutellata)",
    "A. m. monticola (Highland)": "Nyuki wa Milimani (A. m. monticola)",
    "A. m. ligustica (Italian)": "Nyuki wa Kiitaliano (A. m. ligustica)",
    "A. m. carnica (Carniolan)": "Nyuki wa Karniolan (A. m. carnica)",
    "Mixed / Unspecified": "Mchanganyiko / Haijulikani",
    "Kenyan Top-Bar": "Mzinga wa Mbao za Juu (KTBH)",
    "Log Hive": "Mzinga wa Gogo",
    "Flow Hive": "Mzinga wa Flow",
    "Entrance (~10 cm)": "Mlangoni (~sm 10)",
    "Under Lid": "Chini ya Mfuniko",
    "Internal Brood": "Ndani ya Eneo la Mabuu",
    "Ambient (~1 m)": "Nje ya Mzinga (~m 1)",
    "Edge v4 Domain Conditioning & Provenance": "Taarifa za Mzinga na Mazingira",
    "Honeybee subspecies": "Aina ya nyuki",
    "Hive box type": "Aina ya mzinga",
    "Microphone placement": "Mahali simu ilipowekwa",
    "Temp °C": "Joto °C",
    "Ambient temperature Celsius": "Halijoto ya nje (°C)",
    "Ceba AI Multi-Modal Field Triage": "Ushauri wa Haraka wa Ceba AI",
    "Analyzing...": "Inachambua...",
    "Analyze with Ceba AI": "Omba Ushauri wa Ceba AI",
    "Peer-Reviewed Acoustic Biomarkers & Evidence Tiers": "Viashiria vya Sauti na Kiwango cha Ushahidi",
    "Tier A: Acoustics · Tier B: Confounders · Tier C: Physical Check":
      "Hatua A: Sauti · Hatua B: Mazingira · Hatua C: Ukaguzi wa Macho",
    "OSBH 500/250 Hz": "Dalili ya Kukosa Malkia",
    "≥0.60 queen-missing": "≥0.60 dalili ya kukosa malkia",
    "<0.60 normal": "<0.60 hali ya kawaida",
    "Wingbeat f0": "Kasi ya Mabawa",
    "Ref 180–285 Hz": "Kawaida: 180–285 Hz",
    "Harmonicity (HNR)": "Uwazi wa Sauti",
    "≥6 dB clear lock": "≥6 dB sauti safi",
    "Noisy / broadband": "Kelele nyingi za nje",
    "Piping / Hissing": "Mlio wa Malkia / Mzomeo",
    "Michelsen 1986 SED": "Utambuzi wa Mlio wa Malkia",
    "Verify Physical Finding (Active Learning Loop)": "Thibitisha Ulichokiona Mzingani",
    "Label what you observed in the brood frames to calibrate future East African LOHO accuracy.":
      "Chagua ulichokiona ulipokagua masega ya mabuu ili kusaidia AI kuwa sahihi zaidi kwa nyuki wa Afrika Mashariki.",
    "Export Report (.md)": "Pakua Ripoti",
    "Download Markdown scientific acoustic report": "Pakua ripoti kamili ya uchambuzi wa sauti",
    "Noise / Non-Bee": "Kelele / Sio Nyuki",
    "Queen seen": "Malkia ameonekana",
    "Day-old eggs": "Mayai mapya (siku 1)",
    "Swarm cells": "Seli za kuhama",
    "Pests / robbing": "Wadudu / wizi wa asali",
    "Optional physical inspection notes...": "Andika maelezo yoyote uliyoona ulipofungua mzinga (hiari)...",
    "Save Verified Ground Truth": "Hifadhi Uthibitisho",
    "Verified physical finding saved for LOHO model retraining!":
      "Asante! Uthibitisho wako umehifadhiwa kusaidia kuboresha usahihi wa AI!",
    "Offline: verification label queued locally and will auto-sync when online.":
      "Bila mtandao: uthibitisho umehifadhiwa kwenye simu na utatumwa mtandao ukirudi.",
    "Sign in to save verification labels.": "Ingia kwenye akaunti yako ili kuhifadhi uthibitisho.",
    "Scientific acoustic report downloaded (.md)": "Ripoti ya uchambuzi wa sauti imepakuliwa",
    // Ceba Triage Questions & Cross-Hive Summaries
    "No sibling hives scanned in the last 24h for apiary-wide cross-checking.":
      "Hakuna mizinga mingine iliyochambuliwa katika saa 24 zilizopita ili kulinganisha shamba zima.",
    "Was the phone held within ~10 cm of the hive entrance out of direct wind?":
      "Je, ulishika simu karibu na mlango wa mzinga (takriban sm 10) mahali pasipo na upepo mkali?",
    "Wind and distance lower SNR below the 4 dB scientific gate.":
      "Upepo na kuwa mbali hupunguza uwazi wa sauti na kuongeza kelele.",
    "Are there solar inverters, generators, or AC lines nearby?":
      "Je, kuna mitambo ya sola, jenereta, au nyaya za umeme karibu na mzinga?",
    "50/60 Hz mains hum masks low-band wingbeat harmonics.":
      "Mvumo wa umeme hufunika sauti za chini za mabawa ya nyuki.",
    "Can you capture a steady 12–15 second clip during calm weather?":
      "Je, unaweza kurekodi kwa utulivu sekunde 12–15 wakati hakuna upepo?",
    "More 2-second STFT windows boost bee-weighted voting reliability.":
      "Rekodi ndefu kidogo huipa AI muda wa kutosha kutambua sauti ya nyuki kwa usahihi zaidi.",
    "Are there peanut-shaped queen/swarm cells along the bottom edges of brood combs?":
      "Je, unaona seli za malkia zenye umbo la karanga kwenye kingo za chini za masega ya mabuu?",
    "Confirms active swarm preparation alongside queen piping.":
      "Hii huthibitisha nyuki wanajiandaa kuhama pamoja na mlio wa malkia.",
    "Is the brood nest backfilled with nectar or are bees bearding heavily at the entrance?":
      "Je, sehemu ya mabuu imejaa mbochi (nekta) au nyuki wamerundikana wengi nje ya mlango?",
    "Congestion triggers swarm departure within 24–72 hours.":
      "Msongamano huwafanya nyuki wahame ndani ya siku 1 hadi 3.",
    "Do you have a spare brood box/nuc ready to perform a preemptive colony split?":
      "Je, una mzinga wa ziada tayari kugawanya kundi hili mapema?",
    "Splitting preserves honey yield and prevents colony loss.":
      "Kugawanya kundi mapema huhifadhi mavuno yako ya asali na kuzuia kupoteza nyuki.",
    "Do you see single day-old upright eggs in the center brood frames?":
      "Je, unaona mayai mapya ya siku moja yaliyosimama wima kwenye masega ya kati?",
    "Presence of day-old eggs rules out queenlessness within the last 3 days.":
      "Ukiona mayai ya siku moja, ina maana malkia alikuwepo ndani ya siku 3 zilizopita.",
    "Are there emergency queen cells drawn on the middle face of worker comb?":
      "Je, kuna seli za dharura za malkia zilizojengwa katikati ya sega la mabuu?",
    "Emergency cells + elevated OSBH 500/250 Hz roar confirm queen loss.":
      "Seli za dharura pamoja na mvumo mkubwa wa wasiwasi huthibitisha malkia amepotea.",
    "When you tap the hive wall, does the buzz stay sustained/wailing instead of dying down in 2s?":
      "Ukigonga mzinga kidogo, je, mvumo unaendelea kwa muda mrefu kama kilio badala ya kutulia baada ya sekunde 2?",
    "Classic physical confirmation of the queenless acoustic roar.":
      "Hii ni dalili ya uhakika kuwa mzinga hauna malkia.",
    "Are there signs of fighting at the entrance, safari ants, small hive beetles, or wax moths?":
      "Je, kuna mapigano mlangoni, siafu, wadudu wadogo wa mzinga, au nondo wa nta?",
    "Acute broadband hissing/stress is frequently triggered by external intruders.":
      "Mzomeo mkali na hasira ya ghafla mara nyingi husababishwa na wavamizi wa nje.",
    "Is ambient temperature above 31°C with bees lined up fanning at the entrance?":
      "Je, kuna joto kali (zaidi ya 31°C) na nyuki wamejipanga mlangoni wakipunga hewa?",
    "Separates healthy thermoregulation from acute colony distress.":
      "Hii husaidia kutofautisha nyuki wanaopooza mzinga tu na nyuki wenye tatizo kubwa.",
    "Have you run a 300-bee alcohol/sugar wash or checked brood cappings for pinholes?":
      "Je, umefanya kipimo cha kupe (nyuki 300 kwa pombe/sukari) au kuangalia kama vifuniko vya mabuu vina vitundu vidogo?",
    "Acoustics alone cannot diagnose Varroa, AFB, EFB, or Nosema — physical verification is required.":
      "Sauti pekee haiwezi kuthibitisha kupe wa Varroa au magonjwa ya mabuu — fungua mzinga na ukague moja kwa moja.",
    "Are returning foragers bringing steady pollen loads at the entrance?":
      "Je, nyuki wanaorudi mzingani wanaleta chavua ya kutosha mlangoni?",
    "Pollen intake confirms active brood rearing.":
      "Nyuki wakileta chavua nyingi, inaonyesha uleaji wa mabuu unaendelea vizuri.",
    "Are 70–80% of frames drawn and covered with bees?":
      "Je, masega mengi (70–80%) yamejengwa na kufunikwa na nyuki?",
    "Adding a super early prevents swarm pressure during Kenyan nectar flows.":
      "Kuongeza sanduku la juu mapema huzuia nyuki kuhama wakati wa msimu wa mbochi (nekta).",
    "Have you verified this healthy scan to strengthen this hive's diurnal baseline?":
      "Je, umethibitisha matokeo haya mazuri ili mfumo ujue hali ya kawaida ya mzinga huu?",
    "Each verified scan sharpens future anomaly z-score detection.":
      "Kila uthibitisho husaidia kugundua matatizo mapya mapema zaidi baadaye.",

    // ── 8. VarroaSimulator.tsx & varroaBiophysics.ts ──────────────────────
    "Varroa Mite & Hive Health Forecast": "Utabiri wa Kupe (Varroa) na Afya ya Mzinga",
    "See how mites grow on bees and inside sealed brood, and test treatments before you apply them.":
      "Ona jinsi kupe wanavyoongezeka juu ya nyuki na ndani ya mabuu yaliyofunikwa, kisha jaribu tiba kabla ya kuitumia shambani.",
    "Pollination Planner": "Mpango wa Uchavushaji",
    "Save Run": "Hifadhi Utabiri",
    "Varroa IPM simulation saved": "Utabiri wa udhibiti wa kupe wa Varroa umehifadhiwa",
    "Current Mite Level": "Kiwango cha Kupe",
    "Stays in the safe zone (under 3%)": "Bado iko salama (chini ya 3%)",
    "Hive Survival & Virus Risk": "Uhai wa Mzinga na Hatari ya Virusi",
    "Safe & Strong": "Salama na Imara",
    "Pollination Ready?": "Tayari kwa Uchavushaji?",
    "Yes — Ready": "Ndiyo — Tayari",
    "Not Yet": "Bado",
    "Needs under 2% mites & strong colony": "Inahitaji kupe chini ya 2% na kundi imara",
    "Forecast Charts": "Chati za Utabiri",
    "Hive & Mite Test": "Mzinga na Kipimo",
    "Compare Plans": "Linganisha Mipango",
    "Mite Level Over Time (Best to Worst Case)": "Ongezeko la Kupe kwa Muda (Hali Bora hadi Mbaya)",
    "Red 3% line = time to treat · Shaded band shows normal weather & brood variation":
      "Mstari mwekundu wa 3% = wakati wa kutibu · Kivuli kinaonyesha mabadiliko ya kawaida ya hali ya hewa na mabuu",
    "3% Treat": "Tibu (3%)",
    "Worst Case": "Hali Mbaya",
    "Expected Mite %": "Makadirio ya Kupe %",
    "Best Case": "Hali Bora",
    "Where Mites Are: On Bees vs. Hidden in Sealed Brood":
      "Mahali Kupe Walipo: Juu ya Nyuki dhidi ya Ndani ya Mabuu",
    "Oxalic acid only kills mites on adult bees — mites inside wax cells stay protected until they hatch":
      "Asidi ya oksaliki huua kupe walio juu ya nyuki wakubwa pekee — kupe walio ndani ya mabuu yaliyofunikwa hubaki salama hadi nyuki wachanga watoke",
    "Hidden in Sealed Brood": "Ndani ya Mabuu Yaliyofunikwa",
    "On Adult Bees": "Juu ya Nyuki Wakubwa",
    "Bee Colony Size vs. Deformed Wing Virus Risk (%)":
      "Idadi ya Nyuki dhidi ya Hatari ya Mabawa Yaliyopinda (%)",
    "High mites spread wing virus that cuts bee lifespan in half — treat early before bees die off":
      "Kupe wengi hueneza virusi vya mabawa vinavyopunguza umri wa nyuki kwa nusu — tibu mapema kabla nyuki hawajapungua",
    "Adult Bees": "Nyuki Wakubwa",
    "Wing Virus Risk %": "Hatari ya Virusi vya Mabawa %",
    "How You Checked for Mites": "Njia Uliyotumia Kupima Kupe",
    "Alcohol / Soap Wash (300 bees)": "Kipimo cha Pombe / Sabuni (nyuki 300)",
    "Powdered Sugar Shake (300 bees)": "Kipimo cha Sukari ya Unga (nyuki 300)",
    "24-Hour Sticky Board Drop": "Ubao wa Gundi (Saa 24)",
    "Honeybee Subspecies / Stock": "Aina ya Nyuki wa Asali",
    "Brood Rearing Intensity": "Kasi ya Kulea Mabuu",
    "Drone Brood Share": "Kiasi cha Mabuu ya Madume",
    "External Drift / Robbing": "Kupe Kutoka Nje / Wizi wa Asali",
    "Ambient Temperature": "Halijoto ya Nje",
    "Starting Adult Bees / Horizon": "Idadi ya Awali ya Nyuki / Muda",
    "Honey Supers On": "Masanduku ya Asali Yamewekwa",
    "Enforces super-safe miticide rules": "Huzingatia dawa salama wakati masanduku ya asali yako juu",
    "Planned Treatments": "Tiba Zilizopangwa",
    "We check temperature safety, honey super safety, and whether the treatment reaches mites inside brood":
      "Tunakagua usalama wa halijoto, usalama wa asali yako, na kama dawa inafikia kupe ndani ya mabuu",
    "No treatments scheduled (Untreated Control). Tap Add to test an IPM protocol.":
      "Hakuna tiba iliyopangwa bado. Bonyeza 'Ongeza' ili kujaribu mpango wa tiba.",
    "Day": "Siku",
    "Remove treatment": "Ondoa tiba",
    "Kills mites on bees:": "Huua kupe juu ya nyuki:",
    "· Reaches sealed brood:": "· Hufikia mabuu yaliyofunikwa:",
    "· Safe temp:": "· Joto salama:",
    "· Honey supers:": "· Masanduku ya asali:",
    "Safe": "Salama",
    "Remove first": "Ondoa kwanza",
    "Survives": "Linasalimika",
    "Peak Wash": "Kiwango cha Juu",
    "Peak DWV": "Hatari Kuu ya Mabawa",
    "End Bees": "Nyuki wa Mwisho",
    "Apply Strategy to Simulator": "Jaribu Mpango Huu",
    // varroaBiophysics.ts treatments, subspecies & strategies
    "Oxalic Acid Vapor (Single)": "Mvuke wa Oksaliki (Mara Moja)",
    "Kills phoretic mites only; low total efficacy (<35%) when capped brood is abundant.":
      "Huua kupe walio juu ya nyuki pekee; ufanisi ni mdogo (<35%) ikiwa mabuu yaliyofunikwa ni mengi.",
    "Oxalic Acid Vapor (3× @ 5-day interval)": "Mvuke wa Oksaliki (Mara 3 kila siku 5)",
    "Hits emerging brood mites across an 11-day window; honey-super safe and zero resistance.":
      "Huua kupe wanaotoka kwenye mabuu ndani ya siku 11; ni salama hata masanduku ya asali yakiwepo na haileti usugu.",
    "Oxalic Acid Sugar Dribble": "Matone ya Oksaliki na Sukari",
    "Best used during a natural or induced brood break; limit to 1× per brood generation.":
      "Bora zaidi wakati mzinga hauna mabuu yaliyofunikwa; tumia mara 1 pekee kwa mzunguko mmoja.",
    "Formic Acid Pads (14-day)": "Pedi za Asidi ya Fomiki (Siku 14)",
    "Penetrates wax cappings and honey-super safe, but DO NOT apply above 29.5°C (queen-kill risk).":
      "Hupenya vifuniko vya nta na ni salama na masanduku ya asali, lakini USITUMIE joto likizidi 29.5°C (inaweza kumuua malkia).",
    "Thymol Gel / Wafers (28-day)": "Jeli / Vipande vya Thymol (Siku 28)",
    "Remove honey supers before use (aroma taint). Strong multi-week knockdown in warm climates.":
      "Ondoa masanduku ya asali kabla ya kutumia (hubadilisha harufu ya asali). Hufanya kazi vizuri sana kwenye maeneo yenye joto.",
    "Amitraz Contact Strips (42-day)": "Vipande vya Amitraz (Siku 42)",
    "Covers 2+ full brood cycles; remove honey supers and rotate with organic acids to avoid resistance.":
      "Hufanya kazi kwa mizunguko 2+ ya mabuu; ondoa masanduku ya asali na ubadilishe na dawa za asili ili kupe wasizoe dawa.",
    "Drone Trap + 14d Brood Break": "Mtego wa Mabuu ya Madume + Mapumziko (Siku 14)",
    "Chemical-free IPM: traps high-fertility drone-brood mites and forces remaining mites phoretic.":
      "Njia bila kemikali: hunasa kupe wengi kwenye mabuu ya madume na kuwaacha wengine wazi juu ya nyuki.",
    "A. m. scutellata (East African)": "Nyuki wa Afrika Mashariki (A. m. scutellata)",
    "Shorter 11.2d capping & stronger hygienic grooming slow mite doubling, but drought/drift still drives spikes.":
      "Mabuu huanguliwa haraka (siku 11.2) na nyuki hawa hujisafisha vizuri, lakini ukame na wizi wa asali bado huongeza kupe.",
    "A. m. ligustica / carnica (European)": "Nyuki wa Ulaya (A. m. ligustica / carnica)",
    "Standard 12.0d worker capping; mite population doubles every ~25–30 days during active brood rearing.":
      "Mabuu hufunikwa kwa siku 12; idadi ya kupe huongezeka mara mbili kila siku 25–30 wakati wa kulea mabuu.",
    "VSH / Hygienic Selected Stock": "Jamii ya Nyuki Wenye Usafi wa Juu",
    "Varroa-Sensitive Hygiene uncapping interrupts reproduction and cuts foundress fertility ~38%.":
      "Nyuki hawa hutambua na kufunua seli zenye kupe wa Varroa, na kupunguza uzazi wa kupe kwa takriban 38%.",
    "Untreated Control": "Bila Tiba (Kulinganisha)",
    "Baseline natural mite & DWV trajectory with zero intervention.":
      "Jinsi kupe na virusi vya mabawa vinavyokua usipoweka tiba yoyote.",
    "Single OA Vapor (Day 45)": "Mvuke Mmoja wa Oksaliki (Siku 45)",
    "Shows why 1× Oxalic Acid fails when capped brood shields 65%+ of mites.":
      "Huonyesha kwa nini dozi 1 ya Oksaliki haitoshi wakati zaidi ya 65% ya kupe wamejificha ndani ya mabuu.",
    "Organic OA 3× Series (Days 40 & 120)": "Mvuke wa Oksaliki Mara 3 (Siku 40 na 120)",
    "Honey-super safe 3-pulse vaporization hitting emerging brood mites.":
      "Mvuke wa mara 3 salama kwa asali yako unaoua kupe kadri nyuki wachanga wanavyotoka.",
    "Integrated IPM (Brood Break + OA + Formic)": "Mpango Kamili (Mapumziko ya Mabuu + Oksaliki + Fomiki)",
    "Mechanical drone/brood break followed by organic acid rotation.":
      "Kutumia mtego wa mabuu ya madume na mapumziko ya mabuu kisha kubadilisha asidi za asili.",

    // ── 9. HiveHealthDashboard.tsx ────────────────────────────────────────
    "Strong (8–10 Frames Brood & Bees)": "Imara (Masega 8–10 ya Mabuu na Nyuki)",
    "Moderate (5–7 Frames)": "Wastani (Masega 5–7)",
    "Weak / Nucleus (<5 Frames)": "Dhaifu / Kundi Dogo (<Masega 5)",
    "Very Strong / Swarm-Prone (>10 Frames)": "Imara Sana / Tayari Kuhama (>Masega 10)",
    "Critical / Queenless (<3 Frames)": "Hatari / Hakuna Malkia (<Masega 3)",
    "Dedicated Honey Production": "Kwa Uzalishaji wa Asali",
    "Available for Pollination Contracts": "Tayari kwa Ukodishaji wa Uchavushaji",
    "Queen Rearing & Breeding": "Kwa Uzalishaji wa Malkia",
    "Splits & Nucleus Production": "Kwa Kugawanya Makundi Mapya",
    "Under Quarantine / Medical Observation": "Chini ya Uangalizi / Matibabu",
    "Wintering / Seasonal Rest": "Mapumziko ya Msimu",
    "Camera access not available. Please allow camera permissions or enter serial code manually.":
      "Kamera haipatikani. Tafadhali ruhusu kamera au andika namba ya kihisi kwa mkono.",
    "No valid QR code or barcode found in selected image":
      "Hakuna msimbo wa QR ulioonekana kwenye picha uliyochagua",
    "Align VitalSensor QR code within frame": "Weka msimbo wa QR wa VitalSensor ndani ya mraba",
    "Initializing camera...": "Inafungua kamera...",
    "Camera Notice": "Taarifa ya Kamera",
    "Upload QR photo / image": "Pakia picha ya msimbo wa QR",
    "Switch to manual code": "Andika namba kwa mkono",
    "Hive Health & Colony Monitoring": "Afya ya Mzinga na Ufuatiliaji",
    "Verified Apiary": "Shamba Lililothibitishwa",
    "Apiary Owner": "Mmiliki wa Shamba",
    "Guest Beekeeper": "Mfugaji Mgeni",
    "Log Assessment": "Rekodi Ukaguzi",
    "Select Hive:": "Chagua Mzinga:",
    "All Hives (Apiary Overview)": "Mizinga Yote (Muhtasari)",
    "(0 hives registered in database)": "(Bado hujasajili mzinga wowote)",
    "Synchronize live GPS for Open-Meteo Weather": "Sawazisha GPS kupata Hali ya Hewa ya Shamba",
    "Sync Live GPS": "Sawazisha GPS",
    "Active Hive Focus": "Mzinga Uliochaguliwa",
    "All Apiary Colonies": "Makundi Yote Shambani",
    "Strength:": "Nguvu:",
    "Strong (8–10 Frames)": "Imara (Masega 8–10)",
    "Awaiting Hive Setup": "Inasubiri Usajili wa Mzinga",
    "Availability:": "Matumizi:",
    "Not Set": "Haijawekwa",
    "Change Sensor": "Badili Kihisi",
    "+ Pair VitalSensor": "+ Unganisha VitalSensor",
    "Health Index": "Afya ya Mzinga",
    "From physical audit": "Kutokana na ukaguzi wako",
    "Awaiting first audit": "Inasubiri ukaguzi wa kwanza",
    "Inspections": "Ukaguzi",
    "0 recorded": "0 zimerekodiwa",
    "0 archived": "0 zimehifadhiwa",
    "Varroa (Sensor)": "Kupe (Kihisi)",
    "0 Mites": "Kupe 0",
    "Sensor detected mites": "Kupe wameonekana na kihisi",
    "Sensor active • Clean hive": "Kihisi kinafanya kazi • Mzinga safi",
    "Sensor required to detect": "Weka kihisi ili kupima",
    "Asian Hornet Alert": "Tahadhari ya Dondora",
    "0 Detected": "0 Wameonekana",
    "Vespa velutina entrance alert": "Tahadhari ya dondora mlangoni",
    "Entrance sensor clear": "Mlango uko salama",
    "In-Hive Data (Physical IoT Sensors)": "Vipimo vya Ndani ya Mzinga (Vihisi)",
    "✓ Active Hardware Link": "✓ Kihisi Kimeunganishwa",
    "0 Connected Sensors • No internal data": "Hakuna kihisi kilichounganishwa",
    "Brood Chamber": "Sehemu ya Mabuu",
    "VitalSensor Core IoT Device": "Kifaa cha VitalSensor",
    "0 Connected • Sensor Required": "Hakuna kihisi • Unganisha kwanza",
    "In-Hive Humidity": "Unyevu Ndani ya Mzinga",
    "In-Hive Sensor RH": "Unyevu wa Kihisi",
    "Colony Scale": "Mizani ya Mzinga",
    "Live Scale Link": "Mizani Imeunganishwa",
    "No Scale Data": "Hakuna Vipimo vya Mizani",
    "VitalSensor Link": "Muunganisho wa VitalSensor",
    "1 Connected": "1 Kimeunganishwa",
    "0 Connected": "0 Zimeunganishwa",
    "Data streaming": "Vipimo vinapokelewa",
    "Offline / Unpaired": "Haijaunganishwa",
    "Varroa Sensor Detection": "Utambuzi wa Kupe kwa Kihisi",
    "0 Mites (Clean)": "Kupe 0 (Mzinga Safi)",
    "VitalSensor optical & acoustic scan": "Ukaguzi wa picha na sauti wa VitalSensor",
    "Action Req": "Chukua Hatua",
    "Safe Colony": "Kundi Salama",
    "No Sensor": "Hakuna Kihisi",
    "Asian Hornet (Vespa velutina) Guard": "Mlinzi dhidi ya Dondora wa Asia",
    "Entrance acoustic & optical sensor": "Kihisi cha mlangoni (sauti na picha)",
    "Predator Alert": "Tahadhari ya Mvamizi",
    "Entrance Safe": "Mlango Salama",
    "Ambient Apiary Weather (Open-Meteo Live API)":
      "Hali ya Hewa ya Shamba (Mubashara)",
    "Updated Live": "Imesasishwa Sasa",
    "Outdoor Temp": "Joto la Nje",
    "Ambient air": "Hewa ya nje",
    "Outdoor RH": "Unyevu wa Nje",
    "Atmospheric RH": "Unyevu wa hewa",
    "Wind Speed": "Kasi ya Upepo",
    "Safe for flight": "Salama nyuki kuruka",
    "Sky Condition": "Hali ya Anga",
    "Syncing...": "Inasawazisha...",
    "Optimal foraging window": "Muda mzuri wa nyuki kutafuta chakula",
    "Clear sky": "Anga safi",
    "Mainly clear": "Anga safi kiasi",
    "Overcast": "Mawingu mengi",
    "Light rain": "Mvua nyepesi",
    "Showers": "Manyunyu ya mvua",
    "Colony health trend": "Mwenendo wa Afya ya Mzinga",
    "Audited": "Imekaguliwa",
    "No colony health inspections logged yet for your apiary.":
      "Bado hujarekodi ukaguzi wowote wa afya ya mizinga yako.",
    "Tap 'Log Assessment' above to record your first hive evaluation.":
      "Bonyeza 'Rekodi Ukaguzi' hapo juu ili kuanza kuweka kumbukumbu za mzinga wako.",
    "Weather context (14 days back - 7 days ahead)":
      "Hali ya Hewa (Siku 14 zilizopita – Siku 7 zijazo)",
    "Synchronizing live microclimate timeline for apiary...":
      "Inaleta taarifa za hali ya hewa ya shamba lako...",
    "Max °C": "Juu °C",
    "Min °C": "Chini °C",
    "Rain mm": "Mvua mm",
    "Peak": "Kilele",
    "Total": "Jumla",
    "Gusts": "Upepo Mkali",
    "Latest inspections": "Ukaguzi wa Hivi Karibuni",
    "No inspections logged yet.": "Hakuna ukaguzi uliorekodiwa bado.",
    "Latest sound analyses": "Uchambuzi wa Sauti wa Hivi Karibuni",
    "Acoustic VitalSensor Link": "Kihisi cha Sauti (VitalSensor)",
    "No sound analyses archived yet.": "Hakuna uchambuzi wa sauti uliohifadhiwa bado.",
    "Log Hive Assessment": "Rekodi Ukaguzi wa Mzinga",
    "Owner evaluation for Colony Strength, Availability & Health":
      "Rekodi nguvu ya kundi, matumizi na afya ya mzinga wako",
    "Apiary Owner / Inspector": "Mmiliki / Mkaguzi",
    "Colony Strength (Frames of Brood & Bees)": "Nguvu ya Kundi (Masega ya Mabuu na Nyuki)",
    "Owner Assessment": "Ukaguzi wa Mfugaji",
    "Colony Availability (Deployment Purpose)": "Matumizi ya Mzinga Huu",
    "Operational Status": "Hali ya Kazi",
    "Assessment / Sensor Data Type": "Aina ya Ukaguzi au Kihisi",
    "Audit": "Ukaguzi",
    "Varroa Sensor": "Kihisi cha Kupe",
    "Hornet Sensor": "Kihisi cha Dondora",
    "Health Index (0–100%)": "Alama ya Afya (0–100%)",
    "Sensor Detected Varroa Mites": "Kupe wa Varroa Waliotambuliwa na Kihisi",
    "VitalSensor Scan": "Vipimo vya VitalSensor",
    "Enter detected mite count": "Andika idadi ya kupe",
    "Sensor Detected Asian Hornets (Vespa velutina)": "Dondora Waliotambuliwa na Kihisi",
    "Entrance Guard": "Mlinzi wa Mlangoni",
    "Enter detected hornet count": "Andika idadi ya dondora",
    "Pair VitalSensor Serial (Optional)": "Unganisha Namba ya VitalSensor (Hiari)",
    "e.g. VS-KBZ-042": "mfano: VS-KBZ-042",
    "Leave empty if no physical sensor is attached": "Acha wazi kama hujafunga kihisi",
    "Physical Observation Notes": "Maelezo ya Ulichokiona Mzingani",
    "e.g. Queen actively laying on 6 frames, pollen stores plentiful":
      "mfano: Malkia anataga vizuri kwenye masega 6, chavua ni nyingi",
    "Save Assessment": "Hifadhi Ukaguzi",
    "Scan & Pair VitalSensor Hardware": "Changanua na Unganisha VitalSensor",
    "Scan device QR code or enter waterproof casing serial":
      "Changanua msimbo wa QR wa kifaa au andika namba iliyo chini ya kifuniko chake",
    "Live Camera Scan": "Tumia Kamera",
    "Manual Serial Entry": "Andika Namba",
    "Detected Sensor Hardware": "Kihisi Kilichotambuliwa",
    "Rescan QR": "Changanua QR Tena",
    "Select Hive to Mount": "Chagua Mzinga wa Kufunga",
    "VitalSensor Serial Number / QR Code": "Namba ya VitalSensor au Msimbo wa QR",
    "e.g. VS-KBZ-042 or scan QR": "mfano: VS-KBZ-042 au changanua QR",
    "Open Camera QR Scanner": "Fungua Kamera ya QR",
    "Serial code printed on the bottom of the waterproof sensor casing or encoded in QR label.":
      "Namba ya usajili imeandikwa chini ya kifuniko cha kihisi au kwenye kibandiko cha QR.",
    "✓ In-Hive Hardware Verified": "✓ Kihisi cha Mzinga Kimethibitishwa",
    "⚠ Invalid or Mismatched Serial": "⚠ Namba Si Sahihi au Hailingani",
    "Unpair Sensor": "Tenganisha Kihisi",
    "Confirm Pairing": "Thibitisha Muunganisho",
    "Location access denied. Add coordinates to your apiary to sync local weather.":
      "Ruhusa ya GPS imekataliwa. Weka eneo la shamba lako ili kupata hali ya hewa.",
    "Geolocation not supported. Add coordinates to your apiary to sync local weather.":
      "GPS haipatikani kwenye simu hii. Weka eneo la shamba lako ili kupata hali ya hewa.",
    "Acoustic audit: stable queen flight pattern": "Ukaguzi wa sauti: malkia na nyuki wako katika hali thabiti",
    "Physical hive verification": "Ukaguzi halisi wa mzinga",
    "Please enter a valid sensor serial code": "Tafadhali andika namba sahihi ya kihisi",
    "Cannot pair device: serial does not match an In-Hive sensor.":
      "Imeshindwa kuunganisha: namba hii si ya kihisi cha ndani ya mzinga.",

    // ── 10. AlertsPage.tsx & cebaNotificationPrompt.ts ────────────────────
    "Predicted bees/min": "Makadirio ya nyuki/dak",
    "Actual bees/min": "Nyuki halisi/dak",
    "Wind speed (km/h)": "Kasi ya upepo (km/h)",
    "Temperature (°C)": "Halijoto (°C)",
    "Precipitation (mm)": "Mvua (mm)",
    "Bloom intensity (%)": "Kiwango cha maua (%)",
    "Alerts & Notifications": "Tahadhari na Arifa",
    "Threshold rules for colony activity, weather, and bloom conditions":
      "Weka tahadhari za kiotomatiki kwa shughuli za nyuki, hali ya hewa, na kuchanua kwa maua",
    "Enable push": "Washa Arifa",
    "Push active": "Arifa Zimewashwa",
    "New rule": "Tahadhari Mpya",
    "Create alert rule": "Unda Tahadhari",
    "Hive label": "Jina la Mzinga",
    "Metric": "Kipimo",
    "Comparator": "Masharti",
    "Below": "Chini ya",
    "Above": "Juu ya",
    "Equals": "Sawa na",
    "Threshold": "Kiwango",
    "Window (hours)": "Muda (saa)",
    "Save rule": "Hifadhi Tahadhari",
    "No alert rules configured yet.": "Bado hujaweka kanuni zozote za tahadhari.",
    "Test rule": "Jaribu",
    "Disable": "Zima",
    "Enable": "Washa",
    "Delete rule": "Futa",
    "Orchard Solar Time": "Saa ya Jua Shambani",
    "No events yet. All colony vitals are within target parameters.":
      "Hakuna tahadhari yoyote kwa sasa. Mizinga yako yote iko katika hali salama.",
    "Acknowledge": "Nimeona",
    "How alerts work:": "Jinsi tahadhari zinavyofanya kazi:",
    "Activity Forecaster writes daily forecast snapshots; opening the Forecaster or Alerts re-evaluates rules against the latest predictions, weather, and bloom conditions.":
      "Mfumo hukagua utabiri wa kila siku wa nyuki, hali ya hewa na kuchanua kwa maua; ukifungua ukurasa huu, hukagua upya tahadhari zako zote.",
    "Unable to load alert rules": "Imeshindwa kupakia kanuni za tahadhari",
    "Unable to load recent data events": "Imeshindwa kupakia tahadhari za hivi karibuni",
    "Field alert sync interrupted": "Usawazishaji wa tahadhari umekatika",
    "Browser notifications not supported on this mobile device":
      "Arifa za kivinjari hazifanyi kazi kwenye simu hii",
    "Browser push notifications enabled!": "Arifa za papo hapo zimewashwa!",
    "Could not save alert rule": "Imeshindwa kuhifadhi tahadhari",
    "Alert rule created successfully": "Tahadhari imeundwa kikamilifu",
    "Could not remove alert rule": "Imeshindwa kufuta tahadhari",
    "Rule removed": "Tahadhari imefutwa",
    "Could not update rule status": "Imeshindwa kubadili hali ya tahadhari",
    "Could not acknowledge event": "Imeshindwa kuthibitisha tahadhari",
    "BeeYield Alert": "Tahadhari ya BeeYield",
    "Add Apiary Coordinates": "Weka Eneo (GPS) la Shamba",
    "Open Bloom Calendar": "Fungua Kalenda ya Maua",
    "Run Sound Analysis": "Chambua Sauti ya Mzinga",
    "View Flight Forecast": "Tazama Utabiri wa Kuruka",
    "Inspect Hive Health": "Kagua Afya ya Mzinga",
    "Open My Apiaries": "Fungua Mashamba Yangu",

    // ── 11. BeeDiseasesPage.tsx ───────────────────────────────────────────
    "Bee Diseases (Editable)": "Mwongozo wa Magonjwa ya Nyuki",
    "Export": "Pakua CSV",
    "Import": "Ingiza CSV",
    "New Disease": "Ongeza Ugonjwa",
    "“Bees are guardians of biodiversity, invisible partners in agriculture, and lifelines for human survival.”":
      "“Nyuki ni walinzi wa mazingira, washirika muhimu katika kilimo, na chanzo cha uhai wa binadamu.”",
    "— Timothy Nduva, Founder & CEO": "— Timothy Nduva, Mwanzilishi na Mkurugenzi Mkuu",
    "Search diseases, pathogens, symptoms...": "Tafuta ugonjwa, kisababishi, au dalili...",
    "Type:": "Aina:",
    "Severity:": "Ukali:",
    "Parasitic": "Vimelea",
    "Bacterial": "Bakteria",
    "Viral": "Virusi",
    "Fungal": "Kuvu (Fangasi)",
    "Microsporidian": "Vimelea Vidogo (Nosema)",
    "Environmental": "Mazingira",
    "Nutritional": "Lishe",
    "Genetic": "Ukoo / Nasaba",
    "Predator": "Wavamizi",
    "Edit disease": "Hariri ugonjwa",
    "New disease": "Ugonjwa mpya",
    "Name *": "Jina *",
    "Pathogen *": "Kisababishi / Kimelea *",
    "Type": "Aina",
    "Severity": "Ukali",
    "Affected castes": "Nyuki wanaoathirika",
    "Prevention": "Jinsi ya Kuzuia",
    "Symptoms (pipe `|` separated)": "Dalili (tenganisha kwa alama `|`)",
    "Treatments (pipe `|` separated)": "Tiba (tenganisha kwa alama `|`)",
    "Save Disease": "Hifadhi Ugonjwa",
    "No diseases match.": "Hakuna ugonjwa unaolingana na ulichotafuta.",
    "DEFAULT": "MSINGI",
    "Symptoms:": "Dalili:",
    "Treatments:": "Tiba:",
    "Prevention:": "Kinga:",
    "Affects:": "Huathiri:",
    "Notes:": "Maelezo:",
    "CSV format:": "Muundo wa CSV:",
    "name, pathogen, type, severity, symptoms, treatments, prevention, affected_castes, notes — symptoms/treatments use pipe `|` separator.":
      "Safu za CSV: name, pathogen, type, severity, symptoms, treatments, prevention, affected_castes, notes — tenganisha dalili na tiba kwa alama `|`.",
    "Delete Disease Record?": "Futa Taarifa ya Ugonjwa?",
    "Name + pathogen required": "Jina na kisababishi vinahitajika",
    "Updated": "Imesasishwa",
    "Added": "Imeongezwa",
    "Default rows can't be deleted": "Taarifa za msingi haziwezi kufutwa",
    "Deleted": "Imefutwa",
    "No valid rows": "Hakuna taarifa sahihi kwenye faili",
    "Disease record deleted": "Taarifa ya ugonjwa imefutwa",

    // ── 12. SyncTimeline.tsx ──────────────────────────────────────────────
    "Record sync timeline": "Historia ya Usawazishaji",
    "Every inspection and acoustic audit, and exactly what reached Shopify and QuickBooks.":
      "Kila ukaguzi na uchambuzi wa sauti, na kile kilichotumwa kwenda Shopify na QuickBooks.",
    "Acoustic": "Sauti",
    "Failures": "Zilizoshindwa",
    "Re-sync all failures": "Jaribu Tena Zote",
    "Re-sync": "Jaribu Tena",
    "Loading records…": "Inapakia kumbukumbu…",
    "No records yet — log an inspection or run an acoustic audit and it will appear here.":
      "Hakuna kumbukumbu bado — rekodi ukaguzi au chambua sauti ya mzinga na matokeo yataonekana hapa.",
    "synced": "imetumwa",
    "failed": "imeshindwa",
    "skipped": "imerukwa",
    "not sent": "haijatumwa",
    "Not sent yet": "Haijatumwa bado",
    "Inspection — no issues recorded": "Ukaguzi — hakuna tatizo lililorekodiwa",
    "Shopify re-synced": "Shopify imesawazishwa tena",
    "QuickBooks re-synced": "QuickBooks imesawazishwa tena",
    "Re-sync failed": "Imeshindwa kusawazisha tena",
    "Nothing to retry": "Hakuna cha kujaribu tena",

    // ── 13. WhatsAppHubView.tsx & CEBA Messaging Hub Panels ──────────────
    "CEBA Messaging Hub": "Kituo cha Ujumbe cha CEBA",
    "Unified CEBA Messaging, Recipes & Memory": "Ujumbe wa CEBA, Kanuni Otomatiki na Kumbukumbu",
    "Proactive outreach, WhatsApp photo & voice note AI scanning, natural-language automations, bilingual quick commands, and persistent memory across WhatsApp, SMS, Telegram & iMessage.":
      "Taarifa za mapema, uchambuzi wa picha na sauti kwa AI kwenye WhatsApp, kanuni otomatiki za lugha ya kawaida, amri za haraka za Kiswahili na Kiingereza, na kumbukumbu za kudumu kupitia WhatsApp, SMS, Telegram na iMessage.",
    "Proactive outreach, natural-language automations, chat-first agentic actions, and persistent memory across WhatsApp, SMS, Telegram & iMessage.":
      "Taarifa za mapema, kanuni otomatiki za lugha ya kawaida, hatua za AI kupitia mazungumzo, na kumbukumbu za kudumu kupitia WhatsApp, SMS, Telegram na iMessage.",
    "Send Daily Briefing Now": "Tuma Muhtasari wa Leo Sasa",
    "Open WhatsApp": "Fungua WhatsApp",
    "Refresh messaging hub": "Onyesha upya kituo cha ujumbe",
    "Paused (Reply START or toggle Master Enabled)": "Imesitishwa (Jibu ANZA / START au washa Swichi Kuu)",
    "Briefing at": "Muhtasari saa",
    "sensors_connected: true": "vihisi_vimeunganishwa: ndiyo",
    "sensors_connected: false": "vihisi_vimeunganishwa: hapana",
    "Setup & Channels": "Mipangilio na Njia",
    "CEBA AI Chat": "Mazungumzo ya CEBA AI",
    "Recipes & Automations": "Kanuni na Otomatiki",
    "Memory & History": "Kumbukumbu na Historia",
    "Loading CEBA Messaging Hub...": "Inapakia Kituo cha Ujumbe cha CEBA...",
    "Unable to load CEBA Messaging Hub": "Imeshindwa kupakia Kituo cha Ujumbe cha CEBA",

    // WhatsApp Photo & Voice Note AI Scanning + Bilingual Quick Commands
    "WhatsApp Photo & Voice Note AI Scanning": "Uchambuzi wa Picha na Sauti kwa AI kwenye WhatsApp",
    "Instant BeeVision & BeeSound diagnostics directly inside WhatsApp":
      "Uchunguzi wa papo hapo wa BeeVision na BeeSound moja kwa moja ndani ya WhatsApp",
    "No App Required": "Haihitaji Programu Nyingine",
    "Comb & Bee Photo": "Picha ya Sega na Nyuki",
    "Send a comb or bee photo on WhatsApp for instant Varroa mite, brood health, DWV & pest analysis.":
      "Tuma picha ya sega au nyuki kwenye WhatsApp upate uchambuzi wa papo hapo wa kupe wa Varroa, afya ya mabuu, mabawa yaliyopinda (DWV) na wadudu.",
    "Tip: Hold phone 15–25 cm from the comb in indirect daylight.":
      "Dokezo: Shika simu umbali wa sm 15–25 kutoka kwenye sega kwenye mwanga mzuri wa mchana.",
    "10–15s Hive Voice Note": "Ujumbe wa Sauti wa Sekunde 10–15",
    "Send a 10–15s hive voice note on WhatsApp for instant queenless, swarming & colony stress detection.":
      "Tuma ujumbe wa sauti wa sekunde 10–15 wa mzinga kwenye WhatsApp kutambua papo hapo kukosa malkia, dalili za kuhama na msongo wa nyuki.",
    "Tip: Record 10 cm from the hive entrance in calm weather.":
      "Dokezo: Rekodi umbali wa sm 10 kutoka mlango wa mzinga wakati hali ya hewa ni tulivu.",
    "Replies automatically in Kiswahili or English based on your language setting.":
      "Hujibu kiotomatiki kwa Kiswahili au Kiingereza kulingana na mpangilio wako wa lugha.",
    "Try in CEBA AI Chat": "Jaribu Kwenye Mazungumzo ya CEBA AI",
    "Send on WhatsApp": "Tuma Kwenye WhatsApp",
    "Bilingual Quick Commands (Kiswahili & English)": "Amri za Haraka (Kiswahili na Kiingereza)",
    "Text any keyword on WhatsApp, SMS, or Telegram — tap a command to copy":
      "Tuma neno lolote kwenye WhatsApp, SMS, au Telegram — gusa amri kunakili",
    "SW / EN Supported": "Kiswahili / Kiingereza",
    "Live apiary, hive & flight window check":
      "Ukaguzi wa papo hapo wa shamba, mizinga na muda wa nyuki kuruka",
    "Instant daily colony & weather briefing":
      "Muhtasari wa papo hapo wa afya ya nyuki na hali ya hewa ya leo",
    "Show all commands, photo & voice scan tips":
      "Onyesha amri zote na vidokezo vya kutuma picha na sauti",
    "Create a hive inspection or feeding reminder":
      "Weka ukumbusho wa kukagua mzinga au kulisha nyuki",
    "Save a persistent apiary or hive memory":
      "Hifadhi kumbukumbu ya kudumu ya shamba au mzinga wako",
    "Switch CEBA replies to Kiswahili or English":
      "Badili majibu ya CEBA kuwa Kiswahili au Kiingereza",
    "Pause outbound alerts & daily briefings":
      "Sitisha tahadhari na muhtasari wa kila siku",
    "Resume outbound alerts & daily briefings":
      "Endelea kupokea tahadhari na muhtasari wa kila siku",

    // WhatsAppHubView.tsx toasts
    "Could not send verification code": "Imeshindwa kutuma msimbo wa uthibitisho",
    "Verification code did not match": "Msimbo wa uthibitisho haukulingana",
    "Invalid or expired verification code": "Msimbo wa uthibitisho si sahihi au muda wake umeisha",
    "CEBA messaging request failed": "Ombi la ujumbe wa CEBA limeshindwa",
    "Recipe installed": "Kanuni otomatiki imewekwa",
    "Failed to install recipe": "Imeshindwa kuweka kanuni otomatiki",
    "Natural-language automation created": "Kanuni otomatiki ya lugha ya kawaida imeundwa",
    "Could not compile automation rule": "Imeshindwa kuunda kanuni otomatiki",
    "Automation paused": "Kanuni otomatiki imesitishwa",
    "Automation resumed": "Kanuni otomatiki imeendelezwa",
    "Failed to update automation": "Imeshindwa kusasisha kanuni otomatiki",
    "Automation deleted": "Kanuni otomatiki imefutwa",
    "Failed to delete automation": "Imeshindwa kufuta kanuni otomatiki",
    "Proactive outreach check failed": "Ukaguzi wa taarifa za mapema umeshindwa",
    "Memory saved": "Kumbukumbu imehifadhiwa",
    "Failed to save memory": "Imeshindwa kuhifadhi kumbukumbu",
    "Failed to update memory": "Imeshindwa kusasisha kumbukumbu",
    "Memory deleted": "Kumbukumbu imefutwa",
    "Failed to delete memory": "Imeshindwa kufuta kumbukumbu",

    // messagingUtils.tsx & ChannelSetupPanel.tsx
    "WhatsApp Phone Number": "Namba ya Simu ya WhatsApp",
    "+254 7XX XXX XXX or 07XX XXX XXX": "+254 7XX XXX XXX au 07XX XXX XXX",
    "Link your Kenyan or international WhatsApp number in E.164 format.":
      "Unganisha namba yako ya WhatsApp ya Kenya au ya kimataifa (mfano +254...).",
    "SMS Mobile Number": "Namba ya Simu ya SMS",
    "Works offline in low-connectivity yards via Twilio SMS or Africa’s Talking.":
      "Hufanya kazi hata katika mashamba yenye mtandao hafifu kupitia Twilio SMS au Africa’s Talking.",
    "Telegram Chat ID or @username": "Namba ya Gumzo ya Telegram au @jina",
    "@beekeeper_handle or 123456789": "@mfugaji_nyuki au 123456789",
    "Enter your numeric Telegram chat_id (including negative group IDs) or @username.":
      "Ingiza namba yako ya Telegram chat_id (ikiwemo za vikundi) au @jina.",
    "iMessage Phone or Apple ID Email": "Simu ya iMessage au Barua Pepe ya Apple ID",
    "+14155550123 or keeper@icloud.com": "+14155550123 au mfugaji@icloud.com",
    "Link your E.164 phone number or Apple ID email for iMessage relay alerts.":
      "Unganisha namba yako ya simu au barua pepe ya Apple ID kupokea tahadhari za iMessage.",
    "Dry-Run Preview — Add Meta/Twilio env vars to send live":
      "Hali ya Majaribio — Weka funguo za Meta/Twilio ili kutuma mubashara",
    "Dry-Run Preview — Add Twilio SMS / Africa’s Talking keys to send live":
      "Hali ya Majaribio — Weka funguo za Twilio SMS / Africa’s Talking ili kutuma mubashara",
    "Dry-Run Preview — Add TELEGRAM_BOT_TOKEN to send live":
      "Hali ya Majaribio — Weka TELEGRAM_BOT_TOKEN ili kutuma mubashara",
    "Dry-Run Preview — Add IMESSAGE_RELAY_URL / Apple MFB token to send live":
      "Hali ya Majaribio — Weka IMESSAGE_RELAY_URL / tokeni ya Apple MFB ili kutuma mubashara",
    "Meta Cloud API Live": "Meta Cloud API (Mubashara)",
    "Twilio WhatsApp Live": "Twilio WhatsApp (Mubashara)",
    "Twilio SMS Live": "Twilio SMS (Mubashara)",
    "Africa’s Talking SMS Live": "Africa’s Talking SMS (Mubashara)",
    "Telegram Bot API Live": "Telegram Bot API (Mubashara)",
    "iMessage Relay Live": "iMessage Relay (Mubashara)",
    "Daily Briefing": "Muhtasari wa Siku",
    "Weather & Flight": "Hali ya Hewa na Kuruka",
    "Colony Alert": "Tahadhari ya Mzinga",
    "Hourly Data": "Takwimu za Kila Saa",
    "Proactive Recipe": "Kanuni ya Mapema",
    "Agentic Action": "Hatua ya AI",
    "Verification": "Uthibitisho",
    "System Update": "Taarifa ya Mfumo",
    "Inbound": "Ujumbe Ulioingia",
    "Outbound": "Ujumbe Uliotumwa",
    "Verified": "Imethibitishwa",
    "Unlinked": "Haijaunganishwa",
    "Not configured": "Haijasanidiwa",
    "Live": "Mubashara",
    "Dry-Run": "Majaribio",
    "Save & Request Verification Code": "Hifadhi na Omba Msimbo wa Uthibitisho",
    "Dry-Run Verification Preview": "Mwonekano wa Uthibitisho (Majaribio)",
    "Click to autofill code": "Bonyeza kujaza msimbo kiotomatiki",
    "Enter 6-Digit Verification Code": "Ingiza Msimbo wa Uthibitisho wa Tarakimu 6",
    "Confirm": "Thibitisha",
    "Language & Delivery Window": "Lugha na Muda wa Kutuma",
    "Select language": "Chagua lugha",
    "Auto (Match message)": "Otomatiki (Lingana na ujumbe)",
    "English (en)": "Kiingereza (en)",
    "Kiswahili (sw)": "Kiswahili (sw)",
    "Daily Briefing Hour": "Saa ya Muhtasari wa Kila Siku",
    "Select hour": "Chagua saa",
    "Quiet Hours (Optional)": "Saa za Utulivu (Hiari)",
    "Start (UTC)": "Mwanzo (UTC)",
    "End (UTC)": "Mwisho (UTC)",
    "Off": "Imezimwa",
    "Save Schedule & Preferences": "Hifadhi Ratiba na Mapendeleo",
    "Saving...": "Inahifadhi...",
    "Proactive CEBA Outreach": "Taarifa za Mapema za CEBA",
    "Allow CEBA to initiate scheduled briefings, threshold alerts, and user-defined recipes first.":
      "Ruhusu CEBA kuanzisha muhtasari uliopangwa, tahadhari za vizingiti, na kanuni zako kwanza.",
    "Daily Morning Briefing": "Muhtasari wa Asubuhi wa Kila Siku",
    "Scheduled apiary weather window, colony health summary, and today’s top field priority.":
      "Ratiba ya hali ya hewa ya shamba, muhtasari wa afya ya nyuki, na kipaumbele kikuu cha leo shambani.",
    "Weather & Wind Flight Alerts": "Tahadhari za Hali ya Hewa na Upepo",
    "Early alerts for high wind gusts, rain onset, heat stress, and flight window closures.":
      "Tahadhari za mapema za upepo mkali, mvua, joto kali, na kufungwa kwa muda wa nyuki kuruka.",
    "Hive & Colony Alerts": "Tahadhari za Mizinga na Makundi",
    "Colony health reminders, Varroa checks, and forage dearth warnings from real apiary records.":
      "Vikumbusho vya afya ya makundi, ukaguzi wa kupe wa Varroa, na onyo la upungufu wa malisho kutoka kumbukumbu halisi.",
    "Hourly Data Points Summary": "Muhtasari wa Takwimu za Kila Saa",
    "Digest of hourly microclimate, flight verdict, and NDVI forage datapoints across your apiaries.":
      "Muhtasari wa hali ya hewa ya kila saa, uamuzi wa kuruka kwa nyuki, na data ya malisho (NDVI) katika mashamba yako.",
    "Ask CEBA questions, log inspections, add notes, create tasks, and save memories from your thread.":
      "Uliza CEBA maswali, rekodi ukaguzi, ongeza maelezo, tengeneza kazi, na hifadhi kumbukumbu moja kwa moja kwenye mazungumzo.",

    // CebaAgenticChatPanel.tsx
    "Real Apiary & Weather Grounding · EN / Kiswahili · Memory Enabled":
      "Data Halisi ya Mashamba na Hali ya Hewa · EN / Kiswahili · Kumbukumbu Imewashwa",
    "Refresh thread": "Onyesha upya mazungumzo",
    "Grounded strictly in your verified apiaries, hives, tasks, notes & Open-Meteo weather.":
      "Inategemea moja kwa moja mashamba yako yaliyothibitishwa, mizinga, kazi, maelezo na hali ya hewa ya Open-Meteo.",
    "Try an agentic action chip below (create a task, save a note, build a rule, or save a memory) or ask CEBA an apiculture question.":
      "Jaribu kitufe cha hatua hapa chini (tengeneza kazi, hifadhi maelezo, unda kanuni, au hifadhi kumbukumbu) au uliza CEBA swali la ufugaji nyuki.",
    "Preview": "Mwonekano",
    "Agentic Actions & Quick Prompts": "Hatua za AI na Maswali ya Haraka",
    "Create task: Inspect hives tomorrow": "Tengeneza kazi: Kagua mizinga kesho",
    "Add note: Acacia bloom started": "Ongeza maelezo: Miti ya migunga imeanza kuchanua",
    "Remember I prefer Kiswahili": "Kumbuka napendelea Kiswahili",
    "Create rule: alert if wind > 25 km/h": "Unda kanuni: nifahamishe upepo ukizidi 25 km/h",
    "Today's hourly data points report": "Ripoti ya takwimu za kila saa za leo",
    "Can my bees fly right now?": "Je, nyuki wangu wanaweza kuruka sasa?",
    "Varroa & hive health checklist": "Orodha ya ukaguzi wa Varroa na afya ya mzinga",
    "Send": "Tuma",
    "Execute agentic tools & persistent memory": "Tekeleza zana za AI na kumbukumbu za kudumu",
    "Chat-First Agentic Actions": "Hatua za AI Kupitia Mazungumzo",
    "CEBA turns natural-language messages into real account mutations scoped strictly to your apiaries and hives.":
      "CEBA hubadilisha ujumbe wa lugha ya kawaida kuwa hatua halisi kwenye akaunti yako kwa mashamba na mizinga yako pekee.",
    "Quick Text Keywords": "Maneno ya Haraka ya Ujumbe",
    "Confirm (1) or mark false alarm (2) on alerts": "Thibitisha (1) au weka tahadhari ya uongo (2)",
    "Pause outbound messages on this channel": "Sitisha ujumbe unaotoka kwenye njia hii",
    "Resume outbound alerts & briefings": "Endelea kupokea tahadhari na muhtasari",

    // RecipesAutomationsPanel.tsx
    "Proactive Outreach Engine (“Texts You First”)": "Injini ya Taarifa za Mapema (“Inakutumia Ujumbe Kwanza”)",
    "Evaluate Triggers & Send Proactive Alerts Now": "Kagua Vichochezi na Tuma Tahadhari za Mapema Sasa",
    "CEBA evaluates your real apiaries, weather thresholds, forage NDVI, due tasks, and installed recipes without waiting for an inbound user message.":
      "CEBA hukagua mashamba yako halisi, vizingiti vya hali ya hewa, malisho ya NDVI, kazi zinazokaribia, na kanuni zilizowekwa bila kusubiri ujumbe wako.",
    "Channel": "Njia",
    "Auto (Primary)": "Otomatiki (Kuu)",
    "Bypass quiet hours": "Ruka saa za utulivu",
    "Run Proactive Check Now": "Fanya Ukaguzi wa Mapema Sasa",
    "No threshold triggers matched your current apiary & weather conditions.":
      "Hakuna vichochezi vya tahadhari vilivyolingana na hali ya sasa ya shamba na hali ya hewa.",
    "Natural-Language Rule Builder": "Mjenzi wa Kanuni kwa Lugha ya Kawaida",
    "Describe a condition and delivery channel in plain English or Kiswahili — CEBA compiles it into a persistent proactive automation.":
      "Eleza sharti na njia ya kutuma kwa Kiswahili au Kiingereza cha kawaida — CEBA itaiunda kuwa kanuni otomatiki ya kudumu.",
    'e.g. "Alert me on Telegram if wind > 25 km/h"':
      'mfano "Nifahamishe kwenye WhatsApp upepo ukizidi 25 km/h"',
    "Auto Channel": "Njia Otomatiki",
    "Create Rule": "Unda Kanuni",
    "Alert me on Telegram if wind > 25 km/h": "Nifahamishe kwenye Telegram upepo ukizidi 25 km/h",
    "Every morning at 6am send me a Swahili briefing": "Kila asubuhi saa 12 nitumie muhtasari kwa Kiswahili",
    "Text me when temperature drops below 12C": "Nitumie ujumbe halijoto ikishuka chini ya 12°C",
    "Remind me about due hive tasks": "Nikumbushe kuhusu kazi za mizinga zinazokaribia",
    "One-Tap Apiculture Recipes": "Kanuni za Haraka za Ufugaji Nyuki",
    "Install battle-tested proactive apiculture workflows in one click.":
      "Weka mipango ya kiotomatiki ya ufugaji nyuki iliyothibitishwa kwa kubofya mara moja.",
    "Morning Apiary Brief": "Muhtasari wa Asubuhi wa Shamba",
    "Daily morning weather, flight window & colony status briefing.":
      "Muhtasari wa kila asubuhi wa hali ya hewa, muda wa nyuki kuruka na afya ya makundi.",
    "High Wind & Heat Alert": "Tahadhari ya Upepo Mkali na Joto",
    "Alert when wind >= 25 km/h, temp >= 36°C, temp < 12°C, or rain >= 1.5 mm.":
      "Tahadhari upepo ukifika >= 25 km/h, joto >= 36°C, baridi < 12°C, au mvua >= 1.5 mm.",
    "Forage Dearth Watch": "Uangalizi wa Upungufu wa Malisho",
    "Alert when forage dearth risk is high or 1500m NDVI drops below 0.30.":
      "Tahadhari hatari ya ukosefu wa malisho ikiwa juu au NDVI ya m 1500 ikishuka chini ya 0.30.",
    "Due Inspection Reminder": "Ukumbusho wa Ukaguzi Unaokaribia",
    "Proactive reminder when hive tasks or inspections are due today or overdue.":
      "Ukumbusho wa mapema wakati kazi au ukaguzi wa mizinga unastahili leo au umechelewa.",
    "Hourly Telemetry Digest": "Muhtasari wa Takwimu za Kila Saa",
    "Digest of hourly microclimate, flight hours & forage datapoints.":
      "Muhtasari wa hali ya hewa ya kila saa, saa za kuruka na data ya malisho.",
    "Installed (Add Another)": "Imewekwa (Ongeza Nyingine)",
    "1-Tap Install": "Weka Kwa Kubofya 1",
    "Pause, resume, or remove automated briefings and threshold rules.":
      "Sitisha, endeleza, au futa muhtasari otomatiki na kanuni za tahadhari.",
    "No active automations yet. Install a preset recipe or write a natural-language rule above.":
      "Hakuna kanuni otomatiki zinazofanya kazi bado. Weka kanuni ya haraka au andika sharti lako hapo juu.",
    "Active": "Inafanya Kazi",
    "Paused": "Imesitishwa",
    "Pause": "Sitisha",
    "Resume": "Endeleza",
    "Delete automation": "Futa kanuni otomatiki",

    // MemoryAndAuditPanel.tsx
    "Manual Dispatch Channel": "Njia ya Kutuma Ujumbe wa Mkono",
    "Choose which verified channel receives manual briefings and custom updates below.":
      "Chagua njia iliyothibitishwa itakayopokea muhtasari na ujumbe maalum hapa chini.",
    "Send today’s morning colony health, apiary flight score, and priority task list.":
      "Tuma afya ya makundi ya leo asubuhi, alama ya kuruka kwa nyuki, na orodha ya kazi za kipaumbele.",
    "Live Weather & Flight Update": "Taarifa ya Hali ya Hewa na Kuruka",
    "Send live wind speed, temperature, rain probability, and bee flight status.":
      "Tuma kasi ya upepo mubashara, halijoto, uwezekano wa mvua, na hali ya nyuki kuruka.",
    "Send the latest hourly microclimate, flight verdict, and NDVI forage summary.":
      "Tuma muhtasari wa hivi punde wa hali ya hewa ya kila saa, uamuzi wa kuruka, na malisho ya NDVI.",
    "Write a custom field update, inspection note, or reminder...":
      "Andika taarifa maalum ya shamba, maelezo ya ukaguzi, au ukumbusho...",
    "Cross-session & user-isolated": "Inadumu kati ya vipindi na ni ya siri yako",
    'Add memory (e.g. "My Kibwezi yard uses 10-frame Langstroth hives")':
      'Ongeza kumbukumbu (mfano "Shamba langu la Kibwezi lina mizinga ya Langstroth yenye masega 10")',
    "Category": "Kundi",
    "Preference": "Upendeleo",
    "Apiary Fact": "Taarifa ya Shamba",
    "Hive Fact": "Taarifa ya Mzinga",
    "Schedule": "Ratiba",
    "Goal": "Lengo",
    "General": "Jumla",
    "Pinned": "Imebandikwa",
    "Not pinned": "Haijabandikwa",
    "Save Memory": "Hifadhi Kumbukumbu",
    "No saved memories yet. Say “Remember that...” in chat or add a fact above.":
      "Hakuna kumbukumbu zilizohifadhiwa bado. Sema “Kumbuka kuwa...” kwenye mazungumzo au ongeza taarifa hapo juu.",
    "Unpin memory": "Ondoa bandiko la kumbukumbu",
    "Pin memory": "Bandika kumbukumbu",
    "Delete memory": "Futa kumbukumbu",
    "Real DB writes & tool calls": "Mabadiliko halisi ya hifadhidata na zana za AI",
    "No agentic actions logged yet. Try creating a task, note, inspection, or rule in CEBA AI Chat.":
      "Hakuna hatua za AI zilizorekodiwa bado. Jaribu kutengeneza kazi, maelezo, ukaguzi, au kanuni kwenye Mazungumzo ya CEBA AI.",
    "Unified Multi-Channel Delivery Log": "Kumbukumbu ya Uwasilishaji wa Njia Zote",
    "All Channels": "Njia Zote",
    "Proactive": "Za Mapema",
    "Actions": "Hatua",
    "No delivery records match these filters yet.": "Hakuna rekodi za ujumbe zinazolingana na vichujio hivi bado.",
  },

  patterns: [
    // ── BeeVisionCVLab.tsx dynamic patterns ───────────────────────────────
    {
      regex: /^(\d+)\s+photo\(s\)\s+queued\s+offline$/i,
      replace: (m) => `Picha ${m[1]} zimehifadhiwa bila mtandao`,
    },
    {
      regex: /^Active-Learning Ground Truth \((\d+)\s+pending\)$/i,
      replace: (m) => `Uthibitisho wa Mfugaji (${m[1]} zinasubiri)`,
    },
    {
      regex: /^Score\s+(\d+(?:\.\d+)?)\/100\s*•\s*(\d+)\s*det\.$/i,
      replace: (m) => `Afya ${m[1]}/100 • ${m[2]} vilivyoonekana`,
    },
    {
      regex: /^Affected detections:\s*(.+)$/i,
      replace: (m) => `Vilivyoathirika: ${m[1]}`,
    },
    {
      regex: /^Behavior:\s*(.+)$/i,
      replace: (m) => `Tabia ya Nyuki: ${m[1]}`,
    },
    {
      regex: /^Resolution-gated off at current camera distance:\s*(.+)$/i,
      replace: (m) => `Haziwezi kuonekana kwa umbali huu: ${m[1]}`,
    },
    {
      regex: /^(\d+(?:\.\d+)?)\s+bees\/min$/i,
      replace: (m) => `nyuki ${m[1]}/dak`,
    },
    {
      regex: /^(\d+)\s+pollen tracks$/i,
      replace: (m) => `wabeba chavua ${m[1]}`,
    },
    {
      regex: /^(\d+)\s+guard\/fan$/i,
      replace: (m) => `walinzi/wapunga hewa ${m[1]}`,
    },
    {
      regex: /^(\d+)s\s*\((\d+)\s*fr\)$/i,
      replace: (m) => `sek ${m[1]} (picha ${m[2]})`,
    },
    {
      regex: /^Hive #([A-Z0-9]+)$/i,
      replace: (m) => `Mzinga #${m[1]}`,
    },

    // ── BeeVisionDotCanvas.tsx dynamic patterns ───────────────────────────
    {
      regex: /^Verified Comb Cell Segmentation \((\d+)\s+cells\)$/i,
      replace: (m) => `Seli za Sega Zilizotambuliwa (seli ${m[1]})`,
    },
    {
      regex: /^Brood Solidity:\s*(\d+(?:\.\d+)?)%$/i,
      replace: (m) => `Uthabiti wa Mabuu: ${m[1]}%`,
    },
    {
      regex: /^Optical Gate:\s*(PASS|WARN|N\/A)\s*\(Tenengrad\s+([^•]+)\s*•\s*Glare\s+([^%]+)%\)$/i,
      replace: (m) => {
        const status =
          m[1].toUpperCase() === "PASS"
            ? "SAFI"
            : m[1].toUpperCase() === "WARN"
              ? "WASTANI"
              : "HAIPATIKANI";
        return `Ubora wa Picha: ${status} (Ukali ${m[2].trim()} • Mwanga Mkali ${m[3].trim()}%)`;
      },
    },
    {
      regex: /^Varroa ILE:\s*(\d+(?:\.\d+)?)%\s*\(n=(\d+),\s*95% CI\s*([\d.]+)[–-]([\d.]+)%\)$/i,
      replace: (m) => `Kiwango cha Kupe (Varroa): ${m[1]}% (nyuki ${m[2]}, makadirio ${m[3]}–${m[4]}%)`,
    },

    // ── PhotoTriageView.tsx dynamic patterns ──────────────────────────────
    {
      regex: /^Queen Spotted \((\d+)%\)$/i,
      replace: (m) => `Malkia Ameonekana (${m[1]}%)`,
    },
    {
      regex: /^Retinue:\s*(\d+)\s+workers$/i,
      replace: (m) => `Wasaidizi wa Malkia: nyuki ${m[1]}`,
    },
    {
      regex: /^(\d+)\s+visible bees$/i,
      replace: (m) => `nyuki ${m[1]} wanaoonekana`,
    },
    {
      regex: /^Liebefeld Frame Estimate \(([^)]+)\):$/i,
      replace: (m) => `Makadirio ya Nyuki Kwenye Sega (${m[1]}):`,
    },
    {
      regex: /^(\d+)[–-](\d+)\s+bees$/i,
      replace: (m) => `nyuki ${m[1]}–${m[2]}`,
    },
    {
      regex: /^Varroa:\s*([\d.]+)\/100 bees$/i,
      replace: (m) => `Kupe wa Varroa: ${m[1]} kwa nyuki 100`,
    },
    {
      regex: /^SAHI Boxes \((\d+)\)$/i,
      replace: (m) => `Sehemu Zilizokaguliwa (${m[1]})`,
    },
    {
      regex: /^(\d+)\s+pending offline sync\s*·\s*Sync Now$/i,
      replace: (m) => `${m[1]} zinasubiri mtandao · Sawazisha Sasa`,
    },
    {
      regex: /^Triage API returned HTTP (\d+)$/i,
      replace: (m) => `Huduma ya uchambuzi ilirudisha hitilafu (msimbo ${m[1]})`,
    },

    // ── FrameSensePanel.tsx dynamic patterns ──────────────────────────────
    {
      regex: /^2 Comb cells:\s*(\d+)$/i,
      replace: (m) => `2. Seli za sega: ${m[1]}`,
    },
    {
      regex: /^3 Queen cells:\s*(\d+)\s+cell\s*\/\s*(\d+)\s+cup$/i,
      replace: (m) => `3. Seli za malkia: ${m[1]} / vikombe ${m[2]}`,
    },
    {
      regex: /^4 Bees:\s*(\d+)$/i,
      replace: (m) => `4. Nyuki: ${m[1]}`,
    },
    {
      regex: /^Brood:\s*([\d.]+)%$/i,
      replace: (m) => `Mabuu: ${m[1]}%`,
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
      replace: (m) => `Haionekani: ${m[1]}%`,
    },
    {
      regex: /^Clear \((\d+)\)$/i,
      replace: (m) => `Futa (${m[1]})`,
    },
    {
      regex: /^(\d+)\s+side\(s\)\s+weighted:\s*Brood\s+([\d.]+)%\s*•\s*Reserves\s+([\d.]+)%\s*•\s*Empty\s+([\d.]+)%\s*•\s*(\d+)\s+bees$/i,
      replace: (m) =>
        `Pande ${m[1]} zimepimwa: Mabuu ${m[2]}% • Hifadhi ${m[3]}% • Tupu ${m[4]}% • nyuki ${m[5]}`,
    },
    {
      regex: /^Unread \(covered by bees, glare, or blur\):\s*([\d.]+)%$/i,
      replace: (m) => `Sehemu isiyoonekana (imefunikwa na nyuki, mwanga mkali, au ukungu): ${m[1]}%`,
    },

    // ── SoundAnalysis.tsx & AcousticV3Extensions.tsx dynamic patterns ─────
    {
      regex: /^Recording\s+(\d+)s$/i,
      replace: (m) => `Inarekodi sek ${m[1]}`,
    },
    {
      regex: /^(\d+)\s+offline queued\s*·\s*Sync$/i,
      replace: (m) => `${m[1]} zinasubiri mtandao · Sawazisha`,
    },
    {
      regex: /^Synced (\d+) offline acoustic record\(s\)(?: to cloud)?$/i,
      replace: (m) => `Kumbukumbu ${m[1]} za sauti zimetumwa mtandaoni`,
    },
    {
      regex: /^Acoustic scan complete\s*[—-]\s*([A-Za-z]+)\s*\((\d+)%\)$/i,
      replace: (m) => {
        const states: Record<string, string> = {
          Healthy: "Afya Njema",
          Queenless: "Hakuna Malkia",
          Swarming: "Nyuki Wanahama",
          Stressed: "Kuna Msongo",
          Inconclusive: "Haiko Wazi",
        };
        return `Uchambuzi wa sauti umekamilika — ${states[m[1]] ?? m[1]} (${m[2]}%)`;
      },
    },
    {
      regex: /^Detected (\d+) Hz electrical mains hum; move away from power lines\/inverters and re-record\.$/i,
      replace: (m) =>
        `Mvumo wa umeme (${m[1]} Hz) umesikika; sogea mbali na nyaya za umeme au mtambo wa sola kisha rekodi tena.`,
    },
    {
      regex: /^Tentative:\s*([A-Za-z]+)\s*\((\d+)%\)$/i,
      replace: (m) => {
        const states: Record<string, string> = {
          Healthy: "Afya Njema",
          Queenless: "Hakuna Malkia",
          Swarming: "Nyuki Wanahama",
          Stressed: "Kuna Msongo",
        };
        return `Dalili ya awali: ${states[m[1]] ?? m[1]} (${m[2]}%)`;
      },
    },
    {
      regex: /^([\d.]+)%\s+confidence$/i,
      replace: (m) => `Uhakika ${m[1]}%`,
    },
    {
      regex: /^Harmonic peak\s+(\d+(?:\.\d+)?)\s*Hz$/i,
      replace: (m) => `Kilele cha sauti ${m[1]} Hz`,
    },
    {
      regex: /^Per-hive longitudinal baseline \((.+)\)$/i,
      replace: (m) => `Hali ya kawaida ya mzinga huu (${m[1]})`,
    },
    {
      regex: /^([\d.]+)σ\s*·\s*(\d+)\s+scans$/i,
      replace: (m) => `Tofauti ${m[1]} · rekodi ${m[2]}`,
    },
    {
      regex: /^(\d+)\/(\d+)\s+scans$/i,
      replace: (m) => `rekodi ${m[1]}/${m[2]}`,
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
      replace: (m) => `sek ${m[1]} · vipande ${m[2]}`,
    },
    {
      regex: /^([\d.]+)s\s*·\s*(\d+)\s+windows\s*@\s*(\d+)\s*Hz$/i,
      replace: (m) => `sek ${m[1]} · vipande ${m[2]} @ ${m[3]} Hz`,
    },
    {
      regex: /^(\d+)\s+toot\s*·\s*(\d+)\s+quack\s*·\s*(\d+)%$/i,
      replace: (m) => `mlio wa malkia huru ${m[1]} · ndani ya seli ${m[2]} · ${m[3]}%`,
    },
    {
      regex: /^Live Quality Coach:\s*(.+)$/i,
      replace: (m) => `Mwelekezi wa Sauti: ${m[1]}`,
    },
    {
      regex: /^Ground-truth label \((.+)\) saved with this clip's 13-D acoustic feature vector\.$/i,
      replace: (m) => `Uthibitisho wako (${m[1]}) umehifadhiwa pamoja na taarifa za sauti hii.`,
    },
    {
      regex: /^(\d+)\s+sibling hive\(s\)\s+scanned in the last 24h \((\d+)\s+alert\(s\)\)\.$/i,
      replace: (m) => `Mizinga mingine ${m[1]} ilichambuliwa ndani ya saa 24 zilizopita (tahadhari ${m[2]}).`,
    },
    {
      regex: /^Isolated colony event:\s*(\d+)\s+sibling hive\(s\)\s+scanned within 24h tested Healthy\s*[—-]\s*issue is likely internal to (.+)\.$/i,
      replace: (m) =>
        `Tatizo la mzinga mmoja tu: mizinga mingine ${m[1]} iliyochambuliwa ndani ya saa 24 ina afya njema — pengine shida iko ndani ya ${m[2]} pekee.`,
    },
    {
      regex: /^Apiary-wide anomaly:\s*(\d+)\/(\d+)\s+sibling hives also showed acoustic alerts in the last 24h\s*[—-]\s*suspect environmental stressor \(heat, safari ants, robbing, wind, or nearby pesticide drift\)\.$/i,
      replace: (m) =>
        `Tahadhari ya shamba zima: mizinga mingine ${m[1]}/${m[2]} pia ilionyesha shida ya sauti ndani ya saa 24 — kagua joto kali, siafu, wizi wa asali, upepo, au dawa za shambani zilizo karibu.`,
    },

    // ── VarroaSimulator.tsx & varroaBiophysics.ts dynamic patterns ────────
    {
      regex: /^Highest Mite Level \((\d+)d\)$/i,
      replace: (m) => `Kiwango cha Juu cha Kupe (siku ${m[1]})`,
    },
    {
      regex: /^(\d+)\s+on bees\s*·\s*(\d+)\s+in brood$/i,
      replace: (m) => `${m[1]} juu ya nyuki · ${m[2]} ndani ya mabuu`,
    },
    {
      regex: /^Needs treatment by Day (\d+)$/i,
      replace: (m) => `Tibu kabla ya Siku ya ${m[1]}`,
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
      replace: (m) => `Hatari ya Kundi Kufa Siku ya ${m[1]}`,
    },
    {
      regex: /^Loaded "(.+)" into simulator$/i,
      replace: (m) => `Mpango "${m[1]}" umewekwa kwenye utabiri`,
    },
    {
      regex: /^Ambient ([\d.]+)°C exceeds (.+) ceiling \(([\d.]+)°C\)\s*[—-]\s*high risk of queen loss & brood kill\.$/i,
      replace: (m) =>
        `Joto la nje (${m[1]}°C) limezidi kiwango salama cha ${m[2]} (${m[3]}°C) — usitumie dawa hii sasa, inaweza kumuua malkia na mabuu.`,
    },
    {
      regex: /^Ambient ([\d.]+)°C is below (.+) effective minimum \(([\d.]+)°C\)\.$/i,
      replace: (m) => `Joto la nje (${m[1]}°C) ni la chini sana kwa ${m[2]} kufanya kazi vizuri (inahitaji angalau ${m[3]}°C).`,
    },
    {
      regex: /^(.+) is NOT honey-super safe\s*[—-]\s*remove harvest supers before Day (\d+) to avoid honey residue\/taint\.$/i,
      replace: (m) =>
        `${m[1]} SI salama ukiwa na masanduku ya asali — ondoa masanduku ya mavuno kabla ya Siku ya ${m[2]} ili kulinda ubora na ladha ya asali yako.`,
    },
    {
      regex: /^Single (.+) on Day (\d+) cannot penetrate capped brood \(~(\d+)% of mites sealed\)\. Switch to OA Vapor 3× or pair with a brood break\.$/i,
      replace: (m) =>
        `Dozi moja ya ${m[1]} Siku ya ${m[2]} haiwezi kufikia kupe walio ndani ya mabuu yaliyofunikwa (takriban ${m[3]}% wamejificha). Tumia Mvuke wa Oksaliki mara 3 au changanya na mapumziko ya mabuu.`,
    },

    // ── HiveHealthDashboard.tsx dynamic patterns ──────────────────────────
    {
      regex: /^Owner:\s*(.+)$/i,
      replace: (m) => `Mmiliki: ${m[1]}`,
    },
    {
      regex: /^Live GPS Synced\s*·\s*(.+)$/i,
      replace: (m) => `GPS Imesawazishwa · ${m[1]}`,
    },
    {
      regex: /^Serial:\s*(.+)$/i,
      replace: (m) => `Namba ya Kihisi: ${m[1]}`,
    },
    {
      regex: /^(\d+)\s+logged by owner$/i,
      replace: (m) => `${m[1]} zimerekodiwa nawe`,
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
      replace: (m) => `Dondora ${m[1]} Wameonekana`,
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
      replace: (m) => `Hali ya hewa ya nje katika ${m[1]} • Taarifa mubashara`,
    },
    {
      regex: /^Apiary synced to live GPS:\s*(.+)$/i,
      replace: (m) => `Eneo la shamba limesawazishwa kwa GPS: ${m[1]}`,
    },
    {
      regex: /^Logged (.+) assessment for (.+)$/i,
      replace: (m) => `Ukaguzi wa ${m[1]} umehifadhiwa kwa ${m[2]}`,
    },
    {
      regex: /^Unpaired VitalSensor from (.+)$/i,
      replace: (m) => `VitalSensor imetenganishwa na ${m[1]}`,
    },
    {
      regex: /^VitalSensor (.+) paired to (.+)$/i,
      replace: (m) => `VitalSensor ${m[1]} imeunganishwa na ${m[2]}`,
    },
    {
      regex: /^Scanned VitalSensor code:\s*(.+)$/i,
      replace: (m) => `Namba ya VitalSensor imesomwa: ${m[1]}`,
    },
    {
      regex: /^Valid sensor format recognized \((.+)\)\. Ready to mount\.$/i,
      replace: (m) => `Kihisi sahihi kimetambuliwa (${m[1]}). Tayari kufungwa mzingani.`,
    },
    {
      regex: /^Colony health evaluated as (.+)$/i,
      replace: (m) => `Afya ya mzinga imerekodiwa kuwa ${m[1]}`,
    },
    {
      regex: /^(.+)\s*•\s*\[Sensor Active\]$/i,
      replace: (m) => `${m[1]} • [Kihisi Kinafanya Kazi]`,
    },
    {
      regex: /^(.+)\s*•\s*\[Manual \/ 0 Sensors\]$/i,
      replace: (m) => `${m[1]} • [Ukaguzi wa Mkono]`,
    },
    {
      regex: /^(.+)\s+\(Currently (.+)\)$/i,
      replace: (m) => `${m[1]} (Sasa: ${m[2]})`,
    },
    {
      regex: /^(.+)\s+\(Unpaired\)$/i,
      replace: (m) => `${m[1]} (Haijaunganishwa)`,
    },

    // ── AlertsPage.tsx dynamic patterns ───────────────────────────────────
    {
      regex: /^Active rules \((\d+)\)$/i,
      replace: (m) => `Tahadhari Zinazofanya Kazi (${m[1]})`,
    },
    {
      regex: /^Recent events \((\d+)\)$/i,
      replace: (m) => `Matukio ya Hivi Karibuni (${m[1]})`,
    },
    {
      regex: /^(\d+)h window$/i,
      replace: (m) => `muda wa saa ${m[1]}`,
    },

    // ── BeeDiseasesPage.tsx dynamic patterns ──────────────────────────────
    {
      regex: /^(\d+)\s+diseases\s*·\s*CRUD \+ CSV\s*·\s*per-device \+ global defaults$/i,
      replace: (m) => `Magonjwa ${m[1]} · Hariri + CSV · data ya simu na mfumo`,
    },
    {
      regex: /^Exported (\d+)$/i,
      replace: (m) => `Zimepakuliwa ${m[1]}`,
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
      replace: (m) => `Una uhakika unataka kufuta taarifa ya "${m[1]}"?`,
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

    // ── WhatsAppHubView.tsx & CEBA Messaging Hub dynamic patterns ─────────
    {
      regex: /^Verified\s*·\s*(.+)$/i,
      replace: (m) => `Imethibitishwa · ${m[1]}`,
    },
    {
      regex: /^Pending Verification\s*·\s*(.+)$/i,
      replace: (m) => `Inasubiri Uthibitisho · ${m[1]}`,
    },
    {
      regex: /^No (.+) address linked$/i,
      replace: (m) => `Hakuna anwani ya ${m[1]} iliyounganishwa`,
    },
    {
      regex: /^Copy ([A-Z0-9 /]+)$/,
      replace: (m) => `Nakili ${m[1]}`,
    },
    {
      regex: /^Copied command:\s*(.+)$/i,
      replace: (m) => `Amri imenakiliwa: ${m[1]}`,
    },
    {
      regex: /^Send "(.+)" to CEBA on WhatsApp$/i,
      replace: (m) => `Tuma "${m[1]}" kwa CEBA kwenye WhatsApp`,
    },
    {
      regex: /^Failed to save (.+) settings$/i,
      replace: (m) => `Imeshindwa kuhifadhi mipangilio ya ${m[1]}`,
    },
    {
      regex: /^Enter your (.+) first\.$/i,
      replace: (m) => `Ingiza ${m[1]} yako kwanza.`,
    },
    {
      regex: /^Dry-run verification code generated:\s*(.+)$/i,
      replace: (m) => `Msimbo wa uthibitisho wa majaribio umetengenezwa: ${m[1]}`,
    },
    {
      regex: /^6-digit verification code sent via (.+)$/i,
      replace: (m) => `Msimbo wa uthibitisho wa tarakimu 6 umetumwa kupitia ${m[1]}`,
    },
    {
      regex: /^(.+) verified!$/i,
      replace: (m) => `${m[1]} imethibitishwa!`,
    },
    {
      regex: /^(.+) logged in (.+) Dry-Run preview$/i,
      replace: (m) => `${m[1]} imerekodiwa kwenye mwonekano wa majaribio wa ${m[2]}`,
    },
    {
      regex: /^(.+) dispatched via (.+)$/i,
      replace: (m) => `${m[1]} imetumwa kupitia ${m[2]}`,
    },
    {
      regex: /^Failed to send (.+)$/i,
      replace: (m) => `Imeshindwa kutuma ${m[1]}`,
    },
    {
      regex: /^CEBA replied & logged \((.+) Dry-Run\)$/i,
      replace: (m) => `CEBA imejibu na kurekodi (Majaribio ya ${m[1]})`,
    },
    {
      regex: /^CEBA reply sent via (.+)$/i,
      replace: (m) => `Jibu la CEBA limetumwa kupitia ${m[1]}`,
    },
    {
      regex: /^CEBA executed (.+) \((.+)\)$/i,
      replace: (m) => `CEBA imetekeleza ${m[1]} (${m[2]})`,
    },
    {
      regex: /^CEBA generated a (.+) reply$/i,
      replace: (m) => `CEBA imeandaa jibu la ${m[1]}`,
    },
    {
      regex: /^Proactive check finished \((\d+) dispatched\)$/i,
      replace: (m) => `Ukaguzi wa mapema umekamilika (${m[1]} zimetumwa)`,
    },
    {
      regex: /^(.+) Address & Verification$/i,
      replace: (m) => `Anwani na Uthibitisho wa ${m[1]}`,
    },
    {
      regex: /^No live (.+) provider configured yet\. Click to autofill code:$/i,
      replace: (m) => `Hakuna mtoa huduma mubashara wa ${m[1]} aliyesanidiwa bado. Bonyeza kujaza msimbo:`,
    },
    {
      regex: /^Configure (.+) language, daily briefing hour, and quiet hours\.$/i,
      replace: (m) => `Sanidi lugha ya ${m[1]}, saa ya muhtasari wa kila siku, na saa za utulivu.`,
    },
    {
      regex: /^Alert & Proactive Channels \((.+)\)$/i,
      replace: (m) => `Tahadhari na Njia za Mapema (${m[1]})`,
    },
    {
      regex: /^Control proactive outreach, telemetry alerts, and agentic CEBA AI chat on (.+)\.$/i,
      replace: (m) => `Dhibiti taarifa za mapema, tahadhari za vihisi, na mazungumzo ya CEBA AI kwenye ${m[1]}.`,
    },
    {
      regex: /^Master Enabled \((.+)\)$/i,
      replace: (m) => `Swichi Kuu Imewashwa (${m[1]})`,
    },
    {
      regex: /^Global on\/off switch for all BeeYield alerts, briefings, and bot replies on (.+)\.$/i,
      replace: (m) => `Swichi kuu ya kuwasha au kuzima tahadhari zote, muhtasari, na majibu ya BeeYield kwenye ${m[1]}.`,
    },
    {
      regex: /^2-Way CEBA AI Chat on (.+)$/i,
      replace: (m) => `Mazungumzo ya Pande 2 na CEBA AI kwenye ${m[1]}`,
    },
    {
      regex: /^(.+) preferences saved$/i,
      replace: (m) => `Mapendeleo ya ${m[1]} yamehifadhiwa`,
    },
    {
      regex: /^CEBA Agentic Copilot\s*·\s*(.+)$/i,
      replace: (m) => `Msaidizi wa CEBA AI · ${m[1]}`,
    },
    {
      regex: /^No (.+) messages yet$/i,
      replace: (m) => `Hakuna ujumbe wa ${m[1]} bado`,
    },
    {
      regex: /^You\s*·\s*(.+)$/i,
      replace: (m) => `Wewe · ${m[1]}`,
    },
    {
      regex: /^Ask CEBA or run an action on (.+) \(e\.g\. "Remind me tomorrow to feed HIVE-01"\)\.\.\.$/i,
      replace: (m) => `Uliza CEBA au tekeleza hatua kwenye ${m[1]} (mfano "Nikumbushe kesho kulisha HIVE-01")...`,
    },
    {
      regex: /^Also deliver reply to my (.+) \(verify channel first for live dispatch\)$/i,
      replace: (m) => `Pia tuma jibu kwenye ${m[1]} yangu (thibitisha njia kwanza kutuma mubashara)`,
    },
    {
      regex: /^Also deliver reply to my (.+)$/i,
      replace: (m) => `Pia tuma jibu kwenye ${m[1]} yangu`,
    },
    {
      regex: /^Evaluated:\s*(\d+)$/i,
      replace: (m) => `Zilizokaguliwa: ${m[1]}`,
    },
    {
      regex: /^Dispatched:\s*(\d+)$/i,
      replace: (m) => `Zilizotumwa: ${m[1]}`,
    },
    {
      regex: /^Suppressed:\s*(\d+)$/i,
      replace: (m) => `Zilizozuiliwa: ${m[1]}`,
    },
    {
      regex: /^Active Automations & Recipes \((\d+)\)$/i,
      replace: (m) => `Kanuni Otomatiki Zinazofanya Kazi (${m[1]})`,
    },
    {
      regex: /^Channel:\s*(.+)$/i,
      replace: (m) => `Njia: ${m[1]}`,
    },
    {
      regex: /^Trigger:\s*(.+)$/i,
      replace: (m) => `Kichochezi: ${m[1]}`,
    },
    {
      regex: /^Hour:\s*(.+)$/i,
      replace: (m) => `Saa: ${m[1]}`,
    },
    {
      regex: /^Cooldown:\s*(\d+)m$/i,
      replace: (m) => `Muda wa Kusubiri: dak ${m[1]}`,
    },
    {
      regex: /^Send via (.+)$/i,
      replace: (m) => `Tuma kupitia ${m[1]}`,
    },
    {
      regex: /^Custom (.+) Update$/i,
      replace: (m) => `Ujumbe Maalum wa ${m[1]}`,
    },
    {
      regex: /^Compose a custom dispatch or field note to your verified (.+) address\.$/i,
      replace: (m) => `Andika ujumbe maalum au maelezo ya shamba kwa anwani yako iliyothibitishwa ya ${m[1]}.`,
    },
    {
      regex: /^Persistent CEBA Memory \((\d+)\)$/i,
      replace: (m) => `Kumbukumbu za Kudumu za CEBA (${m[1]})`,
    },
    {
      regex: /^Agentic Action Log \((\d+)\)$/i,
      replace: (m) => `Kumbukumbu ya Hatua za AI (${m[1]})`,
    },
    {
      regex: /^Inbound & outbound messages across all channels \((\d+)\)$/i,
      replace: (m) => `Ujumbe ulioingia na uliotumwa kupitia njia zote (${m[1]})`,
    },
    {
      regex: /^via (.+)$/i,
      replace: (m) => `kupitia ${m[1]}`,
    },
  ],
};
