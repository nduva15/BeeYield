import type { SwahiliKamusiModule } from "./types";

/**
 * Kamusi ya Kiswahili Sanifu — Mashamba ya Nyuki, Hali ya Hewa na Mizinga
 * =========================================================================
 * Covers:
 * 1. MyPlacesView.tsx
 * 2. ApiariesPage.tsx (re-exporting src/components/ApiariesPage.tsx)
 * 3. ApiaryForm.tsx
 * 4. WeatherToolView.tsx
 * 5. ApiaryWeatherApp.tsx
 * 6. WeatherTelemetryPanel.tsx
 * 7. DailyPollinationWeatherBanner.tsx
 * 8. SiteMicroclimateTopographyBanner.tsx
 * 9. BeeYieldHivesView.tsx
 * 10. HivesTable.tsx
 * 11. HiveForm.tsx
 * 12. HiveFormModal.tsx
 * 13. ApisenseHarvestWeightCard.tsx
 * 14. IoTColonyHealthStatusCard.tsx
 * 15. FrameAccountingLedgerCard.tsx
 */
export const KAMUSI_APIARIES_WEATHER_HIVES: SwahiliKamusiModule = {
  phrases: {
    // =========================================================================
    // 1. MY PLACES & APIARY DETAIL VIEWS (MyPlacesView.tsx)
    // =========================================================================
    "Site Intelligence": "Taarifa za Eneo",
    "Site": "Eneo",
    "Operational data for this location.": "Taarifa muhimu za eneo hili.",
    "Interactive": "Shirikishi",
    "Analytics": "Uchambuzi",
    "TOTAL UNITS": "JUMLA YA MIZINGA",
    "Healthy": "Afya Njema",
    "Alerts": "Tahadhari",
    "Critical": "Hatari Kubwa",
    "AREA (AC)": "ENEO (EKARI)",
    "No synthetic charts. Add real data/harvest data to populate analytics.":
      "Hakuna chati za kubuni. Weka takwimu halisi au za mavuno ili kuona uchambuzi.",
    "Asset Matrix": "Mpangilio wa Mizinga",
    "High-Density Grid": "Mpangilio wa Mizinga Mingi",
    "Grid view": "Mwonekano wa Kadi",
    "List view": "Mwonekano wa Orodha",
    "No hives yet": "Hakuna mizinga bado",
    "Hive": "Mzinga",
    "Devices": "Vifaa",
    "Device management": "Usimamizi wa vifaa",
    "Add hive": "Ongeza Mzinga",
    "Deleting location...": "Inafuta eneo...",
    "Location deleted.": "Eneo limefutwa.",
    "Could not delete. Please try again.": "Haikuweza kufuta. Jaribu tena.",
    "Edit Location": "Hariri Eneo",
    "Add New Location": "Ongeza Eneo Jipya",
    "Register your first apiary before entering the dashboard.":
      "Sajili shamba lako la kwanza la nyuki kabla ya kuingia kwenye dashibodi.",

    // =========================================================================
    // 2. APIARY FORM (ApiaryForm.tsx)
    // =========================================================================
    "Pivot moved to searched location.": "Alama ya ramani imehamishwa kwenye eneo ulilotafuta.",
    "Location not found. Try a different name.": "Eneo halikupatikana. Jaribu jina jingine.",
    "Search failed. Check your connection.": "Utafutaji umeshindwa. Kagua mtandao wako.",
    "Please enter a location name.": "Tafadhali weka jina la eneo.",
    "Saving location...": "Inahifadhi eneo...",
    "Location updated successfully": "Eneo limesasishwa",
    "New location registered!": "Eneo jipya limesajiliwa!",
    "Could not save. Please try again.": "Haikuweza kuhifadhi. Jaribu tena.",
    "Site Identifier*": "Jina la Shamba*",
    "Acacia Valley 01": "Bonde la Mgunga 01",
    "Placement": "Aina ya Shamba",
    "Select type": "Chagua aina",
    "Permanent Site": "Shamba la Kudumu",
    "Migratory Site": "Shamba la Kuhamahama",
    "Breeding Site": "Shamba la Kulea Malkia",
    "Isolation Site": "Eneo la Karantini",
    "Unit Capacity": "Uwezo (Mizinga)",
    "Area (AC)": "Ukubwa (Ekari)",
    "Flora": "Maua na Mimea",
    "Deployment Pivot": "Mahali pa Mizinga",
    "Drag to exact hive site": "Sogeza hadi mahali halisi pa mizinga",
    "Search exact location...": "Tafuta eneo halisi...",
    "SEARCH": "TAFUTA",
    "Latitude": "Latitudo",
    "Longitude": "Longitudo",
    "Operational Notes": "Maelezo ya Shamba",
    "Add important notes for this site...": "Ongeza maelezo muhimu kuhusu eneo hili...",
    "Discard_Draft": "Futa Rasimu",
    "UPDATE_DEPLOYMENT": "SASISHA SHAMBA",
    "INITIALIZE_DEPLOYMENT": "SAJILI SHAMBA",

    // =========================================================================
    // 3. WEATHER TOOL & APIARY WEATHER APP (WeatherToolView, ApiaryWeatherApp, WeatherTelemetryPanel)
    // =========================================================================
    "Weather & Agriculture forecast updated": "Hali ya hewa na kilimo imesasishwa",
    "Failed to refresh weather": "Imeshindwa kusasisha hali ya hewa",
    "Geolocation is not supported by your browser.": "Simu au kivinjari chako hakitumii huduma ya GPS.",
    "Open-Meteo Live Weather & Agronomy": "Hali ya Hewa na Kilimo (Moja kwa Moja)",
    "Live Apiary": "Shamba la Nyuki —",
    "Weather": "Hali ya Hewa",
    "Live Apiary Weather": "Hali ya Hewa ya Shamba",
    "7-day forecast, 24-hour temperature curve, wind gusts & 80m flow, humidity & VPD, sea-level/surface pressure, soil moisture, AQI, and spray-safety windows.":
      "Utabiri wa siku 7, mabadiliko ya joto kwa saa 24, upepo mkali, unyevu na ukavu wa hewa, shinikizo la hewa, unyevu wa udongo, ubora wa hewa, na muda salama wa kupiga dawa.",
    "Select apiary": "Chagua shamba la nyuki",
    "Weather data": "Takwimu za hali ya hewa",
    "Unable to fetch live weather": "Imeshindwa kupata hali ya hewa",
    "N/A": "Haipatikani",
    "Weak": "Dhaifu",
    "Moderate": "Wastani",
    "High": "Juu",
    "Very High": "Juu Sana",
    "Extreme": "Kali Sana",
    "Low": "Chini",
    "Good": "Nzuri",
    "Fair": "Wastani",
    "Poor": "Mbaya",
    "Very Poor": "Mbaya Sana",
    "Could not load weather for location": "Haikuweza kupakia hali ya hewa ya eneo hili",
    "Could not find location": "Eneo hilo halikupatikana",
    "Could not refresh weather": "Haikuweza kusasisha hali ya hewa",
    "Apiary Weather": "Hali ya Hewa ya Shamba",
    "Now": "Sasa",
    "Sunset": "Machweo",
    "Sunrise": "Macheo",
    "Wind": "Upepo",
    "North": "Kaskazini",
    "South": "Kusini",
    "East": "Mashariki",
    "West": "Magharibi",
    "Northeast": "Kaskazini-Mashariki",
    "Northwest": "Kaskazini-Magharibi",
    "Southeast": "Kusini-Mashariki",
    "Southwest": "Kusini-Magharibi",
    "North-Northeast": "Kaskazini-Kaskazini-Mashariki",
    "East-Northeast": "Mashariki-Kaskazini-Mashariki",
    "East-Southeast": "Mashariki-Kusini-Mashariki",
    "South-Southeast": "Kusini-Kusini-Mashariki",
    "South-Southwest": "Kusini-Kusini-Magharibi",
    "West-Southwest": "Magharibi-Kusini-Magharibi",
    "West-Northwest": "Magharibi-Kaskazini-Magharibi",
    "North-Northwest": "Kaskazini-Kaskazini-Magharibi",
    "Clear sky": "Anga safi",
    "Mainly clear": "Anga safi kiasi",
    "Partly cloudy": "Mawingu kiasi",
    "Overcast": "Mawingu mengi",
    "Fog": "Ukungu",
    "Light drizzle": "Manyunyu mepesi",
    "Rain": "Mvua",
    "Rain showers": "Mvua za hapa na pale",
    "Thunderstorm": "Mvua na radi",
    "Awaiting Data": "Inasubiri Takwimu",
    "Optimal Bee Flight": "Muda Bora wa Nyuki Kuruka",
    "Restricted Flight": "Nyuki Hawawezi Kuruka Vizuri",
    "Moderate Flight": "Kuruka kwa Wastani",
    "Return to apiary weather": "Rudi kwenye hali ya hewa ya shamba",
    "Apiary": "Shamba la Nyuki",
    "Open-Meteo Live Telemetry": "Hali ya Hewa Moja kwa Moja",
    "Sync live GPS location": "Pata eneo langu (GPS)",
    "Locating...": "Inatafuta eneo...",
    "Sync GPS": "Pata GPS",
    "Search any city, town, or coordinates worldwide": "Tafuta mji, kijiji, au GPS popote",
    "Locations": "Maeneo",
    "Refresh weather": "Sasisha hali ya hewa",
    "My Apiary": "Shamba Langu",
    "Add location": "Ongeza eneo",
    "Search any city, town, or lat,lon worldwide (e.g. Nairobi, Meru, Arusha, London)...":
      "Tafuta mji au GPS (mfano Nairobi, Meru, Arusha)...",
    "Loading...": "Inapakia...",
    "Go": "Nenda",
    "Searching Open-Meteo global locations...": "Inatafuta eneo...",
    "Quick locations": "Maeneo ya haraka",
    "Retry": "Jaribu tena",
    "Loading live weather...": "Inapakia hali ya hewa...",
    "Weather unavailable": "Hali ya hewa haipatikani",
    "Awaiting live data": "Inasubiri taarifa",
    "Agriculture crop profile": "Aina ya zao",
    "7-day forecast": "Utabiri wa siku 7",
    "Less details": "Maelezo machache",
    "Full daily data": "Maelezo kamili ya kila siku",
    "Forecast": "Utabiri",
    "Rain & Prob": "Mvua na Uwezekano",
    "Wind & Gusts": "Upepo Mkali",
    "Sun & UV": "Jua na Miale Kali",
    "ET₀ · GDD · Solar": "Mvukizo · Joto la Ukuaji · Jua",
    "Collapse 7-day forecast": "Funga utabiri wa siku 7",
    "Expand full 7-day forecast": "Fungua utabiri wa siku 7",
    "24-hour forecast": "Utabiri wa saa 24",
    "24-hour temperature curve": "Mabadiliko ya joto (saa 24)",
    "Sync coordinates to load the 24-hour temperature curve.":
      "Weka eneo la GPS kuona mabadiliko ya joto ya saa 24.",
    "Humidity": "Unyevu",
    "Real feel": "Joto Linalohisiwa",
    "Pressure": "Shinikizo la Hewa",
    "Full air quality forecast": "Utabiri kamili wa ubora wa hewa",
    "Agriculture & Bee Forage Intelligence": "Kilimo na Malisho ya Nyuki",
    "Spray Window": "Muda wa Kupiga Dawa",
    "Growing Degree Days": "Joto la Ukuaji wa Mimea",
    "ET₀ & Water Balance": "Mvukizo na Maji ya Udongo",
    "Fungal / Leaf Wet": "Hatari ya Kuvu / Umande",
    "Atmospheric, Wind & Soil Microclimate": "Hali ya Hewa, Upepo na Udongo",
    "Dew Point & VPD": "Umande na Ukavu wa Hewa",
    "Nectar moisture balance": "Hali ya unyevu wa mbochi (nekta)",
    "Humid air (slow drying)": "Hewa yenye unyevu (inakauka polepole)",
    "Ideal nectar & pollen VPD": "Ukavu bora wa hewa kwa mbochi (nekta) na chavua",
    "Dry air (fast nectar evap)": "Hewa kavu (mbochi hukauka haraka)",
    "Wind Gusts & 80m": "Upepo Mkali (Juu na Chini)",
    "10m gust peak": "Upepo mkali zaidi",
    "Clouds & Visibility": "Mawingu na Mwonekano",
    "Sky cover": "Kiwango cha mawingu",
    "Soil (0–18 cm)": "Udongo (0–18 sm)",
    "Root-zone bloom feed": "Unyevu wa mizizi kwa maua",
    "Forecasts, hourly and daily conditions, air quality and place search come from":
      "Utabiri wa hali ya hewa, ubora wa hewa na utafutaji wa maeneo vinatoka",
    ", which aggregates data from national weather services including NOAA, DWD, Meteo-France and ECMWF.":
      ", ambayo inakusanya taarifa kutoka mashirika ya hali ya hewa duniani.",
    "Check": "Kagua",

    // =========================================================================
    // 4. DAILY POLLINATION WEATHER BANNER (DailyPollinationWeatherBanner.tsx)
    // =========================================================================
    "Optimal": "Bora Sana",
    "Restricted": "Hali Ngumu",
    "Daily Pollination Weather": "Hali ya Hewa ya Uchavushaji Leo",
    "Weather-Modeled Flight": "Kadirio la Nyuki Kuruka",
    "In-Hive Sensors: Not Connected": "Vihisi vya Mzinga: Havijaunganishwa",
    "Live daily telemetry from MET Norway (Yr.no) & Open-Meteo. Sensor-only metrics remain unpopulated until hardware is paired.":
      "Taarifa za hali ya hewa za kila siku. Vipimo vya ndani ya mzinga vitaonekana ukishaunganisha vihisi.",
    "Flight Window Today": "Muda wa Nyuki Kuruka Leo",
    "Awaiting hourly forecast": "Inasubiri utabiri wa kila saa",
    "Thermal & Bloom Pace": "Joto na Kuchanua kwa Maua",
    "Nectar & Soil Moisture": "Mbochi (Nekta) na Unyevu wa Udongo",
    "Soil --": "Udongo --",
    "Rain & Wind Risk": "Hatari ya Mvua na Upepo",
    "Rain --": "Mvua --",
    "7-Day Pollination Flight-Readiness Strip": "Utayari wa Nyuki Kuruka (Siku 7)",
    "Tap any day for full metrics": "Gusa siku yoyote kuona maelezo",
    "Attributed daily via Apiary GPS · Satellite NDVI per PRD-08 (upcoming) · In-hive sensors N/A":
      "Inatumia GPS ya shamba · Picha za satelaiti (zinakuja) · Hakuna vihisi vya mzinga",
    "No sensor": "Hakuna kihisi",

    // =========================================================================
    // 5. SITE MICROCLIMATE & TOPOGRAPHY BANNER (SiteMicroclimateTopographyBanner.tsx)
    // =========================================================================
    "Site Coordinates": "Mahali pa Shamba (GPS)",
    "Synced GPS Site": "Eneo la GPS Limepatikana",
    "Kibwezi Baseline": "Kipimo cha Kibwezi",
    "Primary Apiary": "Shamba Kuu",
    "Geolocation not supported by your browser": "Simu au kivinjari chako hakitumii GPS",
    "Locking live GPS & Copernicus 90m elevation...":
      "Inapima GPS na mwinuko wa eneo...",
    "Live Device GPS": "GPS ya Simu",
    "Could not acquire GPS": "Imeshindwa kupata GPS",
    "Applied live site Temp, RH, Wind & Topography to model":
      "Joto, unyevu, upepo na mwinuko halisi vimetumika",
    "Apply Live Weather to Model": "Tumia Hali ya Hewa ya Sasa",
    "Refresh site topography & weather": "Sasisha mwinuko na hali ya hewa",
    "Elevation": "Mwinuko",
    "Slope / Aspect": "Mteremko / Mwelekeo",
    "Temp (Min–Max)": "Joto (Chini–Juu)",
    "RH & VPD": "Unyevu na Ukavu wa Hewa",
    "High evaporation": "Unyevu unapotea haraka",
    "Healthy nectar moisture": "Unyevu mzuri wa mbochi (nekta)",
    "Wind / Gusts": "Upepo / Upepo Mkali",
    "Site Factor": "Athari ya Eneo",
    "Action:": "Hatua:",
    "Zero microclimate or topographic anomalies detected · Recommended entrance orientation:":
      "Hali ya eneo ni nzuri · Elekeza mlango wa mzinga upande wa:",

    // =========================================================================
    // 6. BEEYIELD HIVES VIEW (BeeYieldHivesView.tsx)
    // =========================================================================
    "Offline Baseline": "Hali ya Nje ya Mtandao",
    "← Back to Hives List": "← Rudi Kwenye Mizinga",
    "Detailed hive health, data history, and inspection records.":
      "Afya ya mzinga, historia ya vipimo, na kumbukumbu za ukaguzi.",
    "Go to Inspections": "Fungua Ukaguzi",
    "Close": "Funga",
    "Active": "Hai",
    "Watch": "Uangalizi",
    "Maintenance": "Matengenezo",
    "Top-Bar Hive": "Mzinga wa KTBH (Pau za Juu)",
    "Flow Hive": "Mzinga wa Flow",
    "Warré Hive": "Mzinga wa Warré",
    "Commercial Deep 12": "Mzinga Mkubwa (Masega 12)",
    "Dadant": "Mzinga wa Dadant",
    "African Honey Bee (Apis mellifera scutellata)": "Nyuki wa Kiafrika",
    "Carniolan (Apis mellifera carnica)": "Nyuki wa Carniolan",
    "Italian (Apis mellifera ligustica)": "Nyuki wa Kiitaliano",
    "Buckfast Hybrid": "Chotara wa Buckfast",
    "Caucasian (Apis mellifera caucasia)": "Nyuki wa Caucasian",
    "Stingless Bee (Meliponula bocandei)": "Nyuki Wasio na Mwiba",
    "Seasoned Timber / Pine": "Mbao Kavu / Msonobari",
    "Cedar Hardwood": "Mbao Ngumu ya Mwerezi",
    "Cypress Wood": "Mbao ya Msaipresi",
    "Polyurethane Insulated": "Plastiki Inayotunza Joto",
    "Langstroth Composite": "Mchanganyiko wa Langstroth",
    "Routine Colony Inspection": "Ukaguzi wa Kawaida wa Mzinga",
    "Physical inspection of queen presence, brood pattern, and varroa mites.":
      "Kagua mzinga wako kuona kama malkia yupo, hali ya mabuu, na kupe wa Varroa.",
    "Offline diagnostic assessment loaded": "Uchunguzi wa nje ya mtandao umepakiwa",
    "Please enter a hive code / identifier": "Tafadhali weka jina au namba ya mzinga",
    "Updating hive record...": "Inasasisha taarifa za mzinga...",
    "Registering hive colony...": "Inasajili mzinga...",
    "Hive colony updated successfully": "Taarifa za mzinga zimesasishwa",
    "New hive colony registered": "Mzinga mpya umesajiliwa",
    "Failed to save hive colony": "Imeshindwa kuhifadhi mzinga",
    "Failed to delete hive": "Imeshindwa kufuta mzinga",
    "Saving observations...": "Inahifadhi maelezo...",
    "Notes saved successfully": "Maelezo yamehifadhiwa",
    "Could not save notes. Please try again.": "Haikuweza kuhifadhi maelezo. Jaribu tena.",
    "Standard hive health check: queen presence, brood pattern, pest detection.":
      "Ukaguzi wa kawaida: angalia uwepo wa malkia, hali ya mabuu, na wadudu.",
    "Scheduling diagnostic task...": "Inapanga ukaguzi...",
    "Colony inspection scheduled": "Ukaguzi wa mzinga umepangwa",
    "Failed to schedule inspection": "Imeshindwa kupanga ukaguzi",
    "Generating spreadsheet...": "Inaandaa faili ya CSV...",
    "Hives exported successfully as CSV": "Orodha ya mizinga imepakuliwa (CSV)",
    "Export failed. Please try again.": "Upakuaji umeshindwa. Jaribu tena.",
    "Hives &": "Mizinga na",
    "Colonies Directory": "Orodha ya Makundi",
    "Hives & Colonies Directory": "Orodha ya Mizinga na Makundi",
    "Colony health grading, frame architecture, IoT data and apiary bindings":
      "Afya ya makundi, idadi ya masega, vihisi vya mzinga na mashamba",
    "Refresh Hives": "Sasisha Mizinga",
    "Export Hives to Excel": "Pakua Excel",
    "Register Colony / Add Hive": "Ongeza Mzinga",
    "Add Hive": "Ongeza Mzinga",
    "Register Hive Colony & Architecture": "Sajili Mzinga Mpya",
    "Configure 8 – 12 frame architecture, queen genetics, apiary site placement, and pair data hardware.":
      "Chagua idadi ya masega (8 – 12), aina ya nyuki, shamba, na uunganishe kihisi ukipenda.",
    "Add Hive Colony": "Ongeza Mzinga",
    "Total hives": "Jumla ya Mizinga",
    "Active colonies": "Mizinga Yenye Nyuki",
    "Needs attention": "Inahitaji Uangalizi",
    "Monitored hardware": "Mizinga Yenye Vihisi",
    "Hive Setup (8 – 12 Frames):": "Aina ya Mzinga (Masega 8 – 12):",
    "Filtered by frame architecture & apiary": "Imechuja kwa masega na shamba",
    "8 Frames (Top Bar / L-8)": "Masega 8 (KTBH / Langstroth 8)",
    "10 Frames (Langstroth 10)": "Masega 10 (Langstroth 10)",
    "12 Frames (Commercial Deep)": "Masega 12 (Mkubwa wa Kibiashara)",
    "All Apiary Sites": "Mashamba Yote",
    "Edit Hive Colony": "Hariri Mzinga",
    "Register Hive Colony": "Sajili Mzinga",
    "Configure colony architecture, frame count & IoT data":
      "Weka aina ya mzinga, idadi ya masega na kihisi",
    "Close form": "Funga fomu",
    "Colony Assignment & Identity": "Jina na Shamba la Mzinga",
    "Binding colony to physical apiary site": "Chagua shamba ambako mzinga upo",
    "Hive Code / Tag Identifier": "Jina / Namba ya Mzinga",
    "e.g. HIVE-01, BEE-08": "mfano MZINGA-01, BEE-08",
    "Apiary Site Location": "Shamba la Nyuki",
    "No Apiary Registered": "Hakuna Shamba Lililosajiliwa",
    "Colony Health Grade": "Afya ya Kundi",
    "Hive Frame Configuration (8 – 12 Frame Architecture)":
      "Idadi ya Masega (8 – 12)",
    "Total Frame Capacity": "Jumla ya Masega",
    "8 Frames (Top Bar / 8-Frame Langstroth)": "Masega 8 (KTBH / Langstroth 8)",
    "10 Frames (Standard Langstroth 10)": "Masega 10 (Langstroth ya Kawaida)",
    "12 Frames (Commercial Deep 12)": "Masega 12 (Mkubwa wa Kibiashara)",
    "Brood Chamber Frames": "Masega ya Mabuu (Kizazi)",
    "Honey Super Frames": "Masega ya Asali (Juu)",
    "Construction & Bee Subspecies": "Muundo wa Mzinga na Aina ya Nyuki",
    "Hive Construction Type": "Aina ya Mzinga",
    "Bee Subspecies": "Aina ya Nyuki",
    "Hive Material": "Nyenzo (Mbao / Plastiki)",
    "Installation Date": "Tarehe ya Kuweka Mzinga",
    "Pair IoT device (Real-time Brood Temp, Humidity & Scale Weight)":
      "Unganisha kihisi (Joto la mabuu, unyevu na uzito wa mizani)",
    "Sensor Brood Temp (°C)": "Joto la Mabuu (°C)",
    "Sensor Humidity (% RH)": "Unyevu wa Mzinga (%)",
    "Sensor Hive Weight (kg)": "Uzito wa Mzinga (kg)",
    "Beekeeper Field Notes": "Maelezo ya Mfugaji Shambani",
    "Observations on brood density, honey storage, queen genetics, or placement coordinates...":
      "Andika unachoona kuhusu wingi wa mabuu, akiba ya asali, hali ya malkia, au eneo...",
    "AI Colony Health Auditor": "Uchunguzi wa AI wa Afya ya Nyuki",
    "Run clinical diagnosis": "Kagua afya kwa AI",
    "Cancel": "Ghairi",
    "Update Colony Record": "Sasisha Mzinga",
    "Save Colony Record": "Hifadhi Mzinga",
    "Search by hive code, apiary, colony status or frame architecture...":
      "Tafuta kwa jina la mzinga, shamba, hali, au idadi ya masega...",
    "Loading hives & colonies...": "Inapakia mizinga...",
    "No Hives or Colonies Registered Yet": "Bado Hujasajili Mzinga",
    "No Hives Match Your Filter": "Hakuna Mzinga Uliopatikana",
    "Register your first hive colony to bind IoT sensors, track brood chambers, honey supers, and queen performance.":
      "Sajili mzinga wako wa kwanza ili kufuatilia mabuu, masanduku ya asali, malkia na vihisi.",
    "Try clearing your search query or selecting 'All Frame Sizes' / 'All Apiary Sites' above.":
      "Futa utafutaji au chagua 'Ukubwa Wote wa Masega' na 'Mashamba Yote' hapo juu.",
    "Add First Colony": "Sajili Mzinga wa Kwanza",
    "Registered Apiary": "Shamba Lililosajiliwa",
    "ACTIVE": "HAI",
    "STANDBY (NO COLONY)": "WAZI (HAKUNA NYUKI)",
    "Outside": "Nje",
    "Active colony": "Una nyuki",
    "Standby stand (Awaiting swarm)": "Mzinga wazi (Unasubiri nyuki)",
    "Schedule Inspection": "Panga Ukaguzi",
    "Inspect": "Kagua",
    "Notes": "Maelezo",
    "FrameSense AI Comb Analysis": "Uchambuzi wa Sega (FrameSense AI)",
    "Mites Flagged": "Kupe Wamegunduliwa",
    "Irregularity": "Dosari Imegunduliwa",
    "Syrup Nutrition Calculator": "Kikokotoo cha Sharubati",
    "Syrup": "Sharubati",
    "Edit": "Hariri",
    "Hide": "Ficha",
    "Details": "Maelezo",
    "Active Sync Status: Fully Synced": "Imesawazishwa Kikamilifu",
    "BLE Sync": "Bluetooth",
    "Cloud Sync": "Sawazisha Mtandaoni",
    "Battery Level": "Kiwango cha Betri",
    "Mobile app: 42%": "Simu: 42%",
    "Signal Strength": "Nguvu ya Mawimbi",
    "Optimal BLE Range": "Umbali Mzuri wa Bluetooth",
    "Hardware / Firmware": "Kifaa / Toleo",
    "Last Report": "Ripoti ya Mwisho",
    "Frame Architecture:": "Idadi ya Masega:",
    "(Langstroth 10 standard)": "(Kiwango cha Langstroth 10)",
    "Hive Type:": "Aina ya Mzinga:",
    "Bee Genetics:": "Aina ya Nyuki:",
    "African Honey Bee": "Nyuki wa Kiafrika",
    "None (Standby Stand)": "Hakuna (Mzinga Wazi)",
    "Material:": "Nyenzo:",
    "Seasoned Timber / Wood": "Mbao Kavu",
    "Outside Hive Temp:": "Joto Nje ya Mzinga:",
    "(Weather API)": "(Hali ya Hewa)",
    "Hardware:": "Vihisi:",
    "IoT Active": "Kihisi Kinafanya Kazi",
    "No Sensors (Physical Ledger)": "Hakuna Vihisi (Ukaguzi wa Mkono)",
    "Inspection Mode:": "Njia ya Ukaguzi:",
    "Physical Ledger": "Daftari la Mkono",
    "Colony Occupancy:": "Hali ya Nyuki:",
    "Active Producing Colony (Colonized Langstroth Stand)":
      "Mzinga Una Nyuki Wanaozalisha (Langstroth)",
    "Standby Stand (Awaiting Swarm Colonization)":
      "Mzinga Wazi (Unasubiri Nyuki Waingie)",
    "Harvest extraction:": "Uvunaji wa asali:",
    "No harvests recorded yet": "Hakuna mavuno yaliyorekodiwa bado",
    "0 kg (Standby Box — No colony colonized yet)":
      "0 kg (Mzinga Wazi — Bado hauna nyuki)",
    "Apiarist Notes:": "Maelezo ya Mfugaji:",
    "Download PDF report": "Pakua ripoti ya PDF",
    "Deep placement card": "Maelezo ya kina",
    "FrameSense AI Scan": "Kagua Sega (FrameSense AI)",
    "Syrup Nutrition": "Lishe ya Sharubati",
    "Edit colony": "Hariri mzinga",
    "Delete record": "Futa kumbukumbu",
    "IoT Data Hardware Registry": "Vihisi Vilivyounganishwa",
    "Cross-Device Real-time Sync Active (Phone · Laptop · Tablet)":
      "Taarifa Zinasawazishwa Kwenye Simu, Kompyuta na Tableti",
    "0 sensors connected · Cloud database and all screens synchronized":
      "Vihisi 0 vimeunganishwa · Taarifa zimesawazishwa kwenye vifaa vyote",
    "+ Pair Data Device": "+ Unganisha Kihisi",
    "Remove All Sensors": "Ondoa Vihisi Vyote",
    "All connected sensors have been completely removed across phone, laptop, and tablet.":
      "Vihisi vyote vimeondolewa kwenye simu, kompyuta, na tableti.",
    "Device Code": "Namba ya Kifaa",
    "Bound Colony": "Mzinga",
    "Status": "Hali",
    "Battery": "Betri",
    "Heartbeat": "Mawasiliano ya Mwisho",
    "No IoT sensor hardware devices detected": "Hakuna vihisi vilivyounganishwa",
    "All fake and mock data connections have been cleared. Pair a genuine In-Hive or Apiary sensor in the Measurement Tools to stream live data.":
      "Takwimu za majaribio zimeondolewa. Unganisha kihisi halisi cha mzinga au shamba kwenye Zana za Vipimo ili kupata taarifa za moja kwa moja.",
    "Pair Device in Measurement Tools": "Unganisha Kihisi",
    "Unpaired": "Haijaunganishwa",
    "Streaming": "Inatuma Taarifa",
    "Offline": "Nje ya Mtandao",
    "Schedule": "Panga",
    "Inspection": "Ukaguzi",
    "Set a reminder to check on this colony.": "Weka ukumbusho wa kukagua mzinga huu.",
    "Inspection Title": "Kichwa cha Ukaguzi",
    "Due Date": "Tarehe ya Ukaguzi",
    "Diagnostic Scope / Notes": "Mambo ya Kukagua / Maelezo",
    "Save Task": "Hifadhi Kazi",
    "Notes & Observations": "Maelezo na Uchunguzi",
    "Write observations about queen presence, nectar flow, brood frames, or supers...":
      "Andika kuhusu malkia, mbochi (nekta), masega ya mabuu, au masanduku ya asali...",
    "Save Notes": "Hifadhi Maelezo",

    // =========================================================================
    // 7. HIVES TABLE (HivesTable.tsx)
    // =========================================================================
    "Registry ID": "Namba ya Mzinga",
    "Firmware v5.2": "Toleo v5.2",
    "Health State": "Afya",
    "Unknown": "Haijulikani",
    "Biomass": "Uzito",
    "Thermal": "Joto",
    "Signal": "Mawimbi",
    "PWR:": "BETRI:",
    "Search fleet registry...": "Tafuta mzinga...",
    "Live Link": "Imeunganishwa",
    "Registry Null": "Hakuna Mizinga",
    "Revise search parameters": "Badilisha neno la utafutaji",
    "Prev": "Iliyopita",
    "Next": "Inayofuata",

    // =========================================================================
    // 8. HIVE FORM & MODAL (HiveForm.tsx, HiveFormModal.tsx)
    // =========================================================================
    "Please enter a hive ID": "Tafadhali weka namba au jina la mzinga",
    "Please select a location": "Tafadhali chagua shamba",
    "Saving hive data...": "Inahifadhi taarifa za mzinga...",
    "Hive updated successfully": "Mzinga umesasishwa",
    "New hive added successfully": "Mzinga mpya umeongezwa",
    "Could not save changes. Please try again.": "Haikuweza kuhifadhi. Jaribu tena.",
    "Hive Identifier*": "Jina / Namba ya Mzinga*",
    "Hive Acacia 01": "Mzinga Mgunga 01",
    "Location": "Shamba",
    "Select Location": "Chagua Shamba",
    "Hardware Blueprint": "Muundo wa Mzinga",
    "Hive type": "Aina ya mzinga",
    "Select Type": "Chagua Aina",
    "Traditional Log": "Mzinga wa Jadi (Gogo)",
    "Warre": "Mzinga wa Warré",
    "Frame Saturation": "Idadi ya Masega",
    "Brood Chamber Frames (Optional)": "Masega ya Mabuu (Hiari)",
    "e.g. 6 (or leave blank if uncounted)": "mfano 6 (au acha wazi kama hujahesabu)",
    "Bee type": "Aina ya nyuki",
    "Select bee type": "Chagua aina ya nyuki",
    "Italian Bee": "Nyuki wa Kiitaliano",
    "Carniolan Bee": "Nyuki wa Carniolan",
    "Buckfast Bee": "Nyuki wa Buckfast",
    "Operational State": "Hali ya Mzinga",
    "Operational state": "Hali ya mzinga",
    "Select Status": "Chagua Hali",
    "Nominal": "Nzuri",
    "Observation": "Inahitaji Uangalizi",
    "Queenless": "Hana Malkia",
    "Material Specification": "Aina ya Nyenzo",
    "Material": "Nyenzo",
    "Select Material": "Chagua Nyenzo",
    "Wood": "Mbao",
    "Plastic": "Plastiki",
    "Bamboo": "Mianzi",
    "Deployment_Date": "Tarehe ya Kuweka Mzinga",
    "Save changes": "Hifadhi mabadiliko",
    "Edit hive": "Hariri Mzinga",
    "Hive registration in progress.": "Usajili wa mzinga unaendelea.",

    // =========================================================================
    // 9. APISENSE HARVEST WEIGHT CARD (ApisenseHarvestWeightCard.tsx)
    // =========================================================================
    "Pair a hive scale to detect and confirm weight drops.":
      "Unganisha mizani ya mzinga kutambua asali inapovunwa.",
    "Raw Honey": "Asali Mbichi",
    "Harvest drop reset to unconfirmed estimate for testing.":
      "Kadirio la mavuno limerudishwa upya kwa majaribio.",
    "Don't take it yet - the honey is still drying": "Usivune bado — asali bado haijakauka",
    "Honey extraction verified & completed for this cycle":
      "Uvunaji wa asali umekamilika kwa msimu huu",
    "ready for harvest": "tayari kuvunwa",
    "ripening": "inakomaa",
    "harvest completed": "mavuno yamekamilika",
    "Apisense scale data tracks daily nectar intake (+1.8 kg) and nighttime water evaporation (drying). Ready to extract once weight plateaus and moisture stabilizes <18%.":
      "Mizani ya Apisense hupima ongezeko la mbochi (nekta) mchana (+1.8 kg) na kukauka kwa maji usiku. Asali iko tayari kuvunwa uzito unapotulia na unyevu kuwa chini ya 18%.",
    "Select Harvest Season": "Chagua Msimu wa Mavuno",
    "Live": "Sasa",
    "Honey harvested": "Asali iliyovunwa",
    "An estimate from Scale data until you confirm the harvests.":
      "Kadirio la mizani hadi utakapothibitisha kiasi ulichovuna.",
    "Confirm Harvest (~12.5 kg Detected)": "Thibitisha Mavuno (~12.5 kg)",
    "Scale Drop Confirmed (12.5 kg Verified)": "Mavuno Yamethibitishwa (12.5 kg)",
    "Reset confirmation for demo": "Rudisha upya kwa majaribio",
    "Reset": "Weka upya",
    "Harvest ranking": "Mizinga Inayozalisha Zaidi",
    "Apiary harvest total:": "Jumla ya mavuno ya shamba:",
    "Confirm Scale Harvest": "Thibitisha Mavuno",
    "Apisense Data Weight Drop": "Kupungua kwa Uzito (Apisense)",
    "Monitored Hive:": "Mzinga:",
    "Selected Hive": "Mzinga Uliochaguliwa",
    "Detected Scale Drop:": "Uzito Uliopungua:",
    "Moisture Content:": "Unyevu wa Asali:",
    "16.8% (Grade A Dry)": "16.8% (Daraja A — Kavu Vizuri)",
    "Extraction Date:": "Tarehe ya Uvunaji:",
    "Confirming this event records an authentic harvest batch in your certified ledger and marks the scale estimate as confirmed.":
      "Ukithibitisha, mavuno haya yatahifadhiwa rasmi kwenye daftari lako la mavuno.",
    "Confirm & Seal Batch": "Thibitisha Mavuno",

    // =========================================================================
    // 10. IOT COLONY HEALTH STATUS CARD (IoTColonyHealthStatusCard.tsx)
    // =========================================================================
    "Check IoT Sync": "Kagua Vihisi",
    "Colony Health": "Afya ya Nyuki",
    "Brood Temp": "Joto la Mabuu",
    "In-Hive RH": "Unyevu wa Mzinga",
    "Pollination Force": "Nguvu ya Uchavushaji",
    "Sync": "Sawazisha",
    "Hives/Acre Force": "Mizinga kwa Ekari",
    "Avg Weight": "Wastani wa Uzito",

    // =========================================================================
    // 11. FRAME ACCOUNTING LEDGER CARD (FrameAccountingLedgerCard.tsx)
    // =========================================================================
    "Per-Hive Frame-by-Frame Accounting (Frames Per Acre Model)":
      "Hesabu ya Masega ya Kila Mzinga",
    "No IoT · No Frame Data": "Hakuna Vihisi · Hakuna Hesabu",
    "Every frame in every hive (adult bee frames, brood frames driving pollen demand, food stores, and empty frames) is accounted for once IoT hive sensors are connected. Connect an ApiSense or PLIP device to populate live frame-level FPA accounting.":
      "Kila sega kwenye mzinga (masega ya nyuki, mabuu, chakula, na matupu) huhesabiwa ukishaunganisha vihisi. Unganisha kifaa cha Apisense au PLIP ili kuona hesabu ya masega kwa ekari moja kwa moja.",
    "Accounted Bee Frames": "Masega ya Nyuki",
    "Brood Frames (Pollen)": "Masega ya Mabuu",
    "Effective FPA": "Masega Hai kwa Ekari",
    "Target Total Frames": "Lengo la Masega",
    "Effective Pollinating": "Masega Yanayochavusha",
    "Effective FPA / Target": "Masega kwa Ekari / Lengo",
    "FPA Benefit": "Faida ya Masega",
    "Box Slots": "Nafasi za Masega",
    "Bee Frames": "Masega ya Nyuki",
    "Brood Frames": "Masega ya Mabuu",
    "Food": "Chakula",
    "Empty": "Tupu",
    "IoT Health": "Afya (Kihisi)",
    "Eff. Frames": "Masega Hai",
    "Grade": "Daraja",
    "Grade A": "Daraja A",
    "Grade B": "Daraja B",
    "Grade C": "Daraja C",
    "IoT Synced": "Kihisi Kimeunganishwa",

    // =========================================================================
    // 12. APIARIES PAGE (ApiariesPage.tsx — Apiary Stations, Hives, Devices, Forage, Harvests)
    // =========================================================================
    "White": "Nyeupe",
    "Yellow": "Njano",
    "Red": "Nyekundu",
    "Green": "Kijani",
    "Blue": "Bluu",
    "White (Years ending in 1, 6)": "Nyeupe (Miaka inayoishia na 1, 6)",
    "Yellow (Years ending in 2, 7)": "Njano (Miaka inayoishia na 2, 7)",
    "Red (Years ending in 3, 8)": "Nyekundu (Miaka inayoishia na 3, 8)",
    "Green (Years ending in 4, 9)": "Kijani (Miaka inayoishia na 4, 9)",
    "Blue (Years ending in 0, 5)": "Bluu (Miaka inayoishia na 0, 5)",
    "At risk": "Hatarini",
    "Standby": "Inasubiri",
    "Uninspected": "Haijakaguliwa",
    "Pending Inspection": "Inasubiri Ukaguzi",
    "No Data": "Hakuna Takwimu",
    "Primary Nectar Flow": "Msimu Mkuu wa Mbochi (Nekta)",
    "Active Bloom": "Maua Yanachanua",
    "High Protein Pollen": "Chavua Yenye Protini Nyingi",
    "Perennial Bloom": "Maua Mwaka Mzima",
    "Spring Stimulation Flow": "Msimu wa Kuchochea Ukuaji",
    "Early Bloom": "Maua ya Mapema",
    "Mineral-Rich Nocturnal Flow": "Mbochi ya Usiku Yenye Madini",
    "Seasonal Bloom": "Maua ya Msimu",
    "Drought Groundcover Sustenance": "Malisho Wakati wa Ukame",
    "Resilient Bloom": "Maua Yanayostahimili Ukame",
    "Medium": "Wastani",
    "Commercial Apiary": "Shamba la Kibiashara",
    "In Land Devices": "Vifaa vya Shambani",
    "Apiary environmental, weather station, soil moisture & perimeter defense":
      "Hali ya hewa ya shamba, unyevu wa udongo na ulinzi wa shamba",
    "In Hive Devices": "Vifaa vya Ndani ya Mzinga",
    "Hive weight data scales, brood core temperature & colony acoustics":
      "Mizani ya uzito, joto la mabuu na sauti za nyuki",
    "Disease Devices": "Vifaa vya Magonjwa na Wadudu",
    "Early Varroa detection, American Foulbrood scanner & biosecurity traps":
      "Ugunduzi wa mapema wa kupe (Varroa), magonjwa ya mabuu na mitego ya wadudu",
    "Weather & Soil": "Hali ya Hewa na Udongo",
    "Scales & Vitals": "Mizani na Afya",
    "Varroa & Disease": "Kupe na Magonjwa",
    "Scan Sensor Hardware QR Code": "Changanua QR ya Kihisi",
    "Please enter a valid sensor serial": "Tafadhali weka namba sahihi ya kihisi",
    "Cannot pair sensor: hardware serial does not match an In-Hive sensor.":
      "Haiwezi kuunganisha: namba hii hailingani na kihisi cha ndani ya mzinga.",
    "Point camera at sensor QR code": "Elekeza kamera kwenye QR ya kihisi",
    "Position hardware barcode or QR label steadily inside frame":
      "Weka lebo ya QR au msimbo pau ndani ya fremu ya kamera",
    "Or Enter Hardware Serial / QR Code Manually:": "Au Andika Namba ya Kifaa / QR:",
    "Apply": "Tumia",
    "No Device": "Hakuna Kifaa",
    "No Scale": "Hakuna Mizani",
    "Measurement": "Kipimo",
    "Show trend": "Onyesha mwelekeo",
    "Toggle fullscreen": "Skrini nzima",
    "7 d": "Siku 7",
    "1 mo.": "Mwezi 1",
    "3 mo.": "Miezi 3",
    "6 mo.": "Miezi 6",
    "Pair Weight Scale Load Cell": "Unganisha Mizani ya Mzinga",
    "Pair VitalSensor Hardware": "Unganisha Kifaa cha VitalSensor",
    "Align Scale Barcode / QR Code": "Panga QR ya Mizani",
    "Align VitalSensor QR code": "Panga QR ya VitalSensor",
    "Point camera at QR code on scale stand or load cell casing":
      "Elekeza kamera kwenye QR chini ya mizani",
    "Point camera at QR code on sensor waterproof casing":
      "Elekeza kamera kwenye QR kwenye kasha la kihisi",
    "Hardware Device Model": "Aina ya Kifaa",
    "Scale Serial / Barcode *": "Namba ya Mizani / Msimbo Pau *",
    "VitalSensor Serial / QR Code *": "Namba ya VitalSensor / QR *",
    "Scan with Camera": "Changanua kwa Kamera",
    "Found on the scale load cell base casing or QR barcode sticker.":
      "Inapatikana chini ya mizani au kwenye stika ya QR.",
    "Found on the waterproof casing label or QR barcode sticker.":
      "Inapatikana kwenye kasha la kihisi au stika ya QR.",
    "✓ Weight Scale Hardware Verified": "✓ Mizani Imethibitishwa",
    "✓ In-Hive Hardware Verified": "✓ Kihisi cha Mzinga Kimethibitishwa",
    "⚠ Invalid or Mismatched Serial": "⚠ Namba ya Kifaa Si Sahihi",
    "Confirm & Pair Scale": "Thibitisha na Unganisha Mizani",
    "Confirm & Pair Sensor": "Thibitisha na Unganisha Kihisi",
    "Connecting to hardware data...": "Inaunganisha na kifaa...",
    "No device connected": "Hakuna kifaa kilichounganishwa",
    "Waiting for sensor stream...": "Inasubiri taarifa kutoka kihisi...",
    "Harvest batch deleted": "Fungu la mavuno limefutwa",
    "Harvest batch updated": "Fungu la mavuno limesasishwa",
    "Beekeeper note saved": "Maelezo ya mfugaji yamehifadhiwa",
    "Back to hive overview": "Rudi kwenye muhtasari wa mzinga",
    "Colony Strength & Brood Frames": "Nguvu ya Kundi na Masega ya Mabuu",
    "Close (Esc)": "Funga",
    "Colony strength is calculated by frames of covered brood & adult bee density.":
      "Nguvu ya kundi hupimwa kwa idadi ya masega yenye mabuu yaliyofunikwa na wingi wa nyuki.",
    "Edit strength": "Hariri nguvu ya kundi",
    "Edit Frames": "Hariri Masega",
    "No colony strength verification recorded": "Bado hujarekodi nguvu ya kundi",
    "Save": "Hifadhi",
    "Colony Strength History": "Historia ya Nguvu ya Kundi",
    "No historical colony strength records logged yet.":
      "Bado hakuna historia ya nguvu ya kundi.",
    "Back to apiaries": "Rudi kwenye mashamba",
    "Apiaries": "Mashamba ya Nyuki",
    "Queenright": "Ana Malkia",
    "VitalSensor Synced": "VitalSensor Imeunganishwa",
    "No Sensor Attached": "Hakuna Kihisi",
    "Previous hive": "Mzinga uliopita",
    "Next hive": "Mzinga unaofuata",
    "More options": "Chaguo zaidi",
    "Hive actions": "Vitendo vya mzinga",
    "Edit Hive Info": "Hariri Mzinga",
    "Scan / Pair Sensor": "Changanua / Unganisha Kihisi",
    "Delete Hive": "Futa Mzinga",
    "Close hive details": "Funga maelezo",
    "Hive state": "Hali ya Mzinga",
    "Inspections": "Ukaguzi",
    "Current weight": "Uzito wa sasa",
    "Honey gain": "Ongezeko la asali",
    "Conditions": "Hali ya Hewa",
    "No scale/environmental station connected to this stand.":
      "Hakuna mizani au kihisi cha hali ya hewa kwenye mzinga huu.",
    "Outside temperature": "Joto la nje",
    "Inside hive temperature": "Joto ndani ya mzinga",
    "No in-hive device connected. Tap '+ Sync Device' below to activate live hourly temperature trend.":
      "Hakuna kihisi ndani ya mzinga. Gusa '+ Unganisha Kifaa' hapa chini kuona mabadiliko ya joto.",
    "Live Stream": "Moja kwa Moja",
    "No in-hive device connected. Tap '+ Sync Device' below to activate live humidity trend.":
      "Hakuna kihisi ndani ya mzinga. Gusa '+ Unganisha Kifaa' hapa chini kuona mabadiliko ya unyevu.",
    "No in-hive device connected. Tap '+ Sync Device' below for barometric pressure data.":
      "Hakuna kihisi ndani ya mzinga. Gusa '+ Unganisha Kifaa' hapa chini kuona shinikizo la hewa.",
    "Hardware Sync State": "Hali ya Vihisi",
    "VitalSensor Online": "VitalSensor Inafanya Kazi",
    "0 Sensors Active": "Hakuna Vihisi Vinavyofanya Kazi",
    "In-Hive VitalSensor": "VitalSensor Ndani ya Mzinga",
    "No device paired": "Hakuna kifaa kilichounganishwa",
    "Disconnected sensor. Data & Varroa acoustic monitoring inactive.":
      "Kihisi kimekatika. Ufuatiliaji wa taarifa na sauti za kupe (Varroa) umesimama.",
    "Unpair": "Tenganisha",
    "Sync Device": "Unganisha Kifaa",
    "Weight Scale Load Cell": "Mizani ya Mzinga",
    "Scale Stand Connected": "Mizani Imeunganishwa",
    "No scale paired": "Hakuna mizani iliyounganishwa",
    "Unpaired scale stand.": "Mizani imetenganishwa.",
    "Sync Scale": "Unganisha Mizani",
    "Biohazard & Parasite Defense": "Ulinzi Dhidi ya Kupe na Magonjwa",
    "Varroa Detection & Health": "Kupe wa Varroa na Afya",
    "Device Required": "Kihisi Kinahitajika",
    "Varroa Alert": "Tahadhari ya Kupe (Varroa)",
    "Sensor Monitored": "Inafuatiliwa na Kihisi",
    "Telemetric Varroa Detection Unavailable": "Ugunduzi wa Kupe kwa Kihisi Haupatikani",
    "Connect VitalSensor": "Unganisha VitalSensor",
    "Log Physical Inspection": "Rekodi Ukaguzi wa Mkono",
    "Varroa Mite Detection Alert": "Tahadhari: Kupe wa Varroa Wamegunduliwa",
    "High Risk": "Hatari Kubwa",
    "Elevated acoustic agitation signature (260 Hz cluster distress) detected by VitalSensor. High probability of phoretic mite load.":
      "Kihisi cha VitalSensor kimesikia nyuki wakihangaika. Kuna uwezekano mkubwa wa kupe wa Varroa — kagua mzinga wako mapema.",
    "Opening Inspection & IPM treatment protocol log.":
      "Inafungua mwongozo wa ukaguzi na matibabu ya kupe.",
    "Apply IPM Treatment Protocol": "Fuata Hatua za Matibabu ya Kupe",
    "Optimal Colony Biosecurity · Varroa Free": "Mzinga uko Salama · Hakuna Kupe wa Varroa",
    "Colony Strength": "Nguvu ya Kundi",
    "View History": "Tazama Historia",
    "Covered brood frames": "Masega yenye mabuu yaliyofunikwa",
    "Unrecorded": "Haijarekodiwa",
    "Queen Assessment": "Hali ya Malkia",
    "Breeding year": "Mwaka wa malkia",
    "Origin": "Asili",
    "Own breeding (Apiary Raised)": "Amekuzwa shambani kwetu",
    "Insemination": "Upandishaji",
    "Natural Drone Congregation": "Upandishaji wa Asili",
    "Beekeeper observation note": "Maelezo ya mfugaji",
    "Add observation...": "Ongeza uchunguzi...",
    "+ Add inspection observation note": "+ Ongeza maelezo ya ukaguzi",

    // Syrup Tab inside ApiariesPage
    "Calculator": "Kikokotoo",
    "Log Feed": "Rekodi Ulishaji",
    "Persists to Apiary Ledger": "Inahifadhiwa Kwenye Daftari",
    "Volume (Litres)": "Kiasi (Lita)",
    "Feed Date": "Tarehe ya Kulisha",
    "Syrup Ratio": "Uwiano wa Sharubati",
    "1:1 (Spring Brood Stimulation)": "1:1 (Kuchochea Mabuu na Ukuaji)",
    "3:2 (All-Purpose Dearth Feeding)": "3:2 (Ulishaji wa Kipindi cha Ukame)",
    "2:1 (Autumn / Winter Storage)": "2:1 (Akiba ya Ukame Mrefu)",
    "Feeder Apparatus": "Chombo cha Kulishia",
    "Rapid Top Feeder (Hive Cover)": "Chombo cha Juu (Kifuniko)",
    "Frame Feeder (In-Hive Division Board)": "Chombo cha Ndani (Sega)",
    "Entrance Boardman Feeder": "Chombo cha Mlangoni",
    "Open Pail / Bucket Feeder": "Chombo cha Ndoo Wazi",
    "Inspection Observations / Additives": "Uchunguzi / Virutubisho Vilivyoongezwa",
    "e.g., Added HiveAlive thymol extract, bees taking enthusiastically":
      "mfano: Nimeongeza dawa ya thymol, nyuki wanakula vizuri",
    "Save to Feeding Ledger": "Hifadhi Kwenye Daftari la Ulishaji",
    "Syrup Recipe Calculator": "Kikokotoo cha Sharubati",
    "Linked hive:": "Mzinga:",
    "Nutritional Ratio:": "Uwiano wa Lishe:",
    "Spring / Stimulation": "Kuchochea Ukuaji",
    "Medium / All-Purpose": "Wastani / Matumizi Yote",
    "Heavy / Storage Feed": "Nzito / Akiba ya Chakula",
    "Medium — all-purpose maintenance feed for dearth periods and summer.":
      "Wastani — chakula cha kawaida kwa vipindi vya ukosefu wa maua na kiangazi.",
    "Thin — simulates natural spring nectar flow, stimulates queen laying & wax comb drawing.":
      "Nyepesi — huiga mbochi (nekta) ya asili, huchochea malkia kutaga na nyuki kujenga masega.",
    "Heavy — dense autumn & winter storage feed with minimal moisture bees need to evaporate.":
      "Nzito — chakula cha akiba chenye maji kidogo ili nyuki wasipate shida kukikausha.",
    "How much syrup do you want to prepare?": "Unataka kutayarisha lita ngapi za sharubati?",
    "Enter desired syrup batch volume": "Weka kiasi cha sharubati unachotaka",
    "Litres": "Lita",
    "Presets:": "Viwango vya Haraka:",
    "Pure Water Required": "Maji Safi Yanayohitajika",
    "Boil & remove from heat": "Chemsha kisha epua motoni",
    "Granulated White Sugar": "Sukari Nyeupe",
    "Pure white sucrose (100%)": "Sukari nyeupe safi (100%)",
    "How to prepare sugar syrup safely": "Jinsi ya kutayarisha sharubati kwa usalama",
    "8 golden rules": "Kanuni 8 muhimu",
    "Use white sugar, pure sucrose.": "Tumia sukari nyeupe safi pekee.",
    "Not brown, not cane molasses, not unrefined. Dark sugars carry ash and indigestible mineral residues — that causes fatal dysentery in bees.":
      "Usitumie sukari ya kahawia, molasi, au isiyosafishwa. Sukari ya rangi ina madini yasiyomeng'enywa na husababisha nyuki kuhara na kufa.",
    "Weigh the sugar on a scale, do not measure by volume.": "Pima sukari kwa mizani, usipime kwa kikombe.",
    "A litre of granulated sugar weighs ~0.85 kg, not 1 kg. Measuring with cups causes inconsistent ratios.":
      "Lita moja ya sukari ina uzito wa takriban kilo 0.85, si kilo 1. Kupima kwa vikombe husababisha uwiano usio sahihi.",
    "Boil water first, take pot off heat — then stir in sugar.": "Chemsha maji kwanza, epua motoni — kisha koroga sukari.",
    "Never boil the sugar solution. Prolonged heating hydrolyzes sucrose into toxic Hydroxymethylfurfural (HMF).":
      "Usichemshe sukari motoni. Moto mwingi huigeuza kuwa sumu hatari inayoua nyuki.",
    "Add sugar gradually and stir until 100% dissolved.": "Weka sukari taratibu na koroga hadi iyeyuke yote.",
    "Undissolved crystals sink to the bottom of the feeder and accelerate premature crystallization.":
      "Sukari isiyoyeyuka huzama chini ya chombo na kufanya sharubati igande mapema.",
    "Serve lukewarm or room temperature, never hot.": "Wape nyuki ikiwa imepoa au vuguvugu, kamwe si ya moto.",
    "Hot syrup will burn worker bees and destabilize core nest humidity.":
      "Sharubati ya moto itawaunguza nyuki na kuharibu hali ya ndani ya mzinga.",
    "Prepare only what the colony consumes in 2–4 days.": "Tayarisha kiasi ambacho nyuki watamaliza ndani ya siku 2–4.",
    "Fermenting syrup in warm weather breeds yeasts and triggers dysentery.":
      "Sharubati inayokaa muda mrefu kwenye joto huchacha na kuwasababishia nyuki kuhara.",
    "Zero spills around the apiary.": "Usimwage sharubati karibu na mizinga.",
    "The smell of spilled sugar water during dearth triggers aggressive robbing frenzies.":
      "Harufu ya maji ya sukari yaliyomwagika wakati wa ukame huchochea nyuki wengine kuja kuiba asali.",
    "Inspect feeder 48 hours post-fill.": "Kagua chombo cha kulishia baada ya siku 2 (saa 48).",
    "Ensure no drowning occurred and verify uptake rate.": "Hakikisha nyuki hawakuzama na angalia kama wanakula vizuri.",
    "Critical Rule:": "Kanuni Muhimu Sana:",
    "Feeding entry removed": "Rekodi ya ulishaji imeondolewa",
    "Delete entry": "Futa rekodi",
    "Use the recipe calculator above to mix and log nutritional feedings.":
      "Tumia kikokotoo hapo juu kupima na kurekodi ulishaji wa nyuki.",
    "Please enter a valid syrup volume": "Tafadhali weka kiasi sahihi cha sharubati",

    // FrameSense Tab inside ApiariesPage
    "+ New Scan": "+ Kagua Picha Mpya",
    "← Back to List": "← Rudi Kwenye Orodha",
    "AI Comb Diagnostics": "Uchunguzi wa Sega (AI)",
    "AI-based analysis of frame photos — classifies comb cells, detects queen cells, determines coverage and estimates the number of bees, and provides clinical apicultural recommendations.":
      "Uchambuzi wa picha za masega kwa AI — hutambua seli za mabuu, seli za malkia, asali, idadi ya nyuki, na kutoa ushauri wa ufugaji.",
    "Add frame photos for analysis": "Ongeza picha za masega kwa uchambuzi",
    "The frame should be fully visible in the photo (no cropped corners or edges) and fill almost the entire view, leaving only a small margin.":
      "Piga picha ya sega lote likionekana wazi (usikatize pembe) na lijaze karibu picha nzima.",
    "Middle (central) frame": "Sega la kati",
    "Required": "Lazima",
    "Tap to capture or upload central frame": "Gusa kupiga picha au kupakia sega la kati",
    "First frame in the hive": "Sega la kwanza mzingani",
    "Optional": "Hiari",
    "Last frame in the hive": "Sega la mwisho mzingani",
    "Running BeeYield AI Vision Model...": "BeeYield AI inachambua picha...",
    "BeeYield AI analyzing frame cells...": "BeeYield AI inachambua seli za sega...",
    "Send for analysis": "Tuma kwa uchambuzi",
    "Central brood frame photo is required for FrameSense analysis":
      "Picha ya sega la kati la mabuu inahitajika kwa uchambuzi wa FrameSense",
    "Uploading high-resolution comb imagery...": "Inapakia picha za sega...",
    "Segmenting worker comb & honey rings...": "Inatenganisha eneo la mabuu na asali...",
    "Running BeeYield Neural Vision & Queen Cell Detect...":
      "Inatafuta seli za malkia na kuhesabu nyuki...",
    "Back to list": "Rudi kwenye orodha",
    "AI Comb Diagnostic Report": "Ripoti ya Uchambuzi wa Sega (AI)",
    "Analysis completed": "Uchambuzi umekamilika",
    "Processing...": "Inachakata...",
    "FrameSense diagnostic certificate prepared for download":
      "Cheti cha uchambuzi wa FrameSense kiko tayari kupakuliwa",
    "Download PDF Certificate": "Pakua Cheti (PDF)",
    "Brood Area Coverage": "Eneo la Mabuu",
    "Stores (Honey/Pollen)": "Akiba (Asali/Chavua)",
    "Comb Surface Drawn": "Sega Lililojengwa",
    "Queen Cells Detected": "Seli za Malkia",
    "Swarm risk: Low": "Hatari ya kuhama: Ndogo",
    "Est. Worker Population": "Kadirio la Nyuki Wafanyakazi",
    "Neural hive estimation": "Kadirio la AI",
    "Comb Architecture & Cell Classification": "Mgawanyo wa Seli za Sega",
    "Worker Brood Capped": "Mabuu Yaliyofunikwa",
    "Eggs & Open Larvae": "Mayai na Mabuu Wazi",
    "Honey & Nectar Perimeter": "Eneo la Asali na Mbochi (Nekta)",
    "Pollen Stores": "Akiba ya Chavua",
    "Empty Drawn Cells": "Seli Tupu Zilizojengwa",
    "Drone Comb": "Sega la Nyuki Dume",
    "BeeYield AI Analysis Summary": "Muhtasari wa Uchambuzi wa BeeYield AI",
    "Back to Analysis List": "Rudi Kwenye Orodha",
    "FrameSense analysis record removed": "Rekodi ya FrameSense imeondolewa",
    "Brood": "Mabuu",
    "Stores": "Akiba",
    "Comb surface": "Uso wa sega",
    "Queen cells": "Seli za malkia",
    "Bees": "Nyuki",
    "No FrameSense photo analyses for this hive yet":
      "Bado hakuna uchambuzi wa picha wa FrameSense kwa mzinga huu",
    'Tap "+ New Scan" above to photograph frames and run BeeYield AI comb vision.':
      'Gusa "+ Kagua Picha Mpya" hapo juu kupiga picha masega yako.',

    // Notes Tab inside ApiariesPage
    "+ Add Note": "+ Ongeza Maelezo",
    "Hands-free Voice Dictation": "Rekodi Maelezo kwa Sauti",
    "Listening...": "Inasikiliza...",
    "Voice Dictate": "Sema kwa Sauti",
    "Voice dictation is not supported by your current browser.":
      "Kuandika kwa sauti hakutumiki kwenye simu au kivinjari hiki.",
    "Listening... Speak your observation notes.": "Inasikiliza... Sema maelezo yako sasa.",
    "Please enter observation text before requesting BeeGPT insights":
      "Andika maelezo kwanza kabla ya kuomba ushauri wa BeeGPT",
    "Please enter observation content": "Tafadhali andika maelezo yako",
    "Observation note saved to hive history": "Maelezo yamehifadhiwa kwenye historia ya mzinga",
    "Category": "Aina",
    "General Observation": "Uchunguzi wa Kawaida",
    "Disease / Varroa Audit": "Magonjwa / Kupe wa Varroa",
    "Feeding & Nutrition": "Ulishaji na Lishe",
    "Honey Flow & Supering": "Asali na Kuongeza Masanduku",
    "Flora Blooming & Forage": "Maua na Malisho",
    "Observation Notes": "Maelezo ya Uchunguzi",
    "Dictate or type observations: brood pattern, queen demeanor, comb drawing, pollen intake, or varroa mite drop...":
      "Sema au andika unachoona: mpangilio wa mabuu, hali ya malkia, ujenzi wa sega, chavua, au kupe wa Varroa...",
    "Quick Tags:": "Lebo za Haraka:",
    "Consulting BeeGPT Apicultural AI...": "Inaomba ushauri kutoka BeeGPT...",
    "Run BeeGPT Clinical Diagnosis": "Omba Ushauri wa BeeGPT",
    "BeeGPT Advisory:": "Ushauri wa BeeGPT:",
    "Save Observation Note": "Hifadhi Maelezo",
    "Search notes by keyword, tag, or observation...":
      "Tafuta maelezo kwa neno au lebo...",
    "All Categories": "Aina Zote",
    "Disease / Varroa": "Magonjwa / Kupe",
    "Feeding / Diet": "Ulishaji / Lishe",
    "Honey Flow": "Mtiririko wa Asali",
    "Weather / Flora": "Hali ya Hewa / Maua",
    "Delete note": "Futa maelezo",
    "Note removed": "Maelezo yameondolewa",
    "BeeGPT Assessment:": "Ushauri wa BeeGPT:",
    'Tap "+ Add Note" to record observations with hands-free voice dictation.':
      'Gusa "+ Ongeza Maelezo" kurekodi uchunguzi kwa kuandika au kutumia sauti.',

    // Inspections & Harvests Tab inside ApiariesPage
    "Physical Inspection Log": "Daftari la Ukaguzi wa Mkono",
    "Log Inspection": "Rekodi Ukaguzi",
    "Temperament": "Tabia ya Nyuki",
    "Calm": "Watulivu",
    "Nervous": "Wenye Wasiwasi",
    "Defensive": "Wenye Kujihami",
    "Aggressive": "Wakali",
    "Inspection Notes": "Maelezo ya Ukaguzi",
    "Queen sighted, healthy brood pattern, pollen stores full...":
      "Malkia ameonekana, mabuu yana afya njema, chavua imejaa...",
    "Save Physical Inspection": "Hifadhi Ukaguzi",
    "Sighted Active": "Ameonekana Hai",
    "Not Sighted": "Hajaonekana",
    "Regular Cycle": "Kawaida",
    "Honey Harvest Batches": "Mafungu ya Mavuno ya Asali",
    "+ Add Harvest": "+ Ongeza Mavuno",
    "Batch Code": "Namba ya Fungu",
    "Quantity (kg)": "Kiasi (kg)",
    "Save Batch Log": "Hifadhi Mavuno",
    "Download Certificate": "Pakua Cheti",
    "No harvests logged yet.": "Hakuna mavuno yaliyorekodiwa bado.",
    "Sensor Pairing": "Unganisha Kihisi",
    "VitalSensor Active": "VitalSensor Inafanya Kazi",
    "Paired VitalSensor Hardware": "VitalSensor Iliyounganishwa",
    "Change": "Badilisha",
    "+ Pair VitalSensor Hardware": "+ Unganisha VitalSensor",

    // Add Device & Edit Hive / Batch / Harvest Modals
    "Please enter or scan a device code / serial": "Tafadhali weka au changanua namba ya kifaa",
    "1. Choose Device Category *": "1. Chagua Aina ya Kifaa *",
    "Select deployment context": "Chagua mahali kinapotumika",
    "2. Device Model / Hardware Type *": "2. Muundo wa Kifaa *",
    "Assign To Hive": "Weka Kwenye Mzinga",
    "Target Colony": "Mzinga Lengwa",
    "-- Unassigned (Station Standby) --": "-- Haijapangwa (Kwenye Akiba) --",
    "3. Scan QR Tag or Enter Hardware Code *": "3. Changanua QR au Andika Namba ya Kifaa *",
    "Scan Sensor (Camera)": "Changanua Kihisi (Kamera)",
    "Scan barcode/QR on the enclosure or enter code manually for weight scales, IoT devices, and pathogen traps.":
      "Changanua QR kwenye kasha au andika namba ya mizani, kihisi, au mtego wa wadudu.",
    "Scan": "Changanua",
    "Register Device": "Sajili Kifaa",
    "Please enter a hive code": "Tafadhali weka jina au namba ya mzinga",
    "Hive Code": "Namba ya Mzinga",
    "Hive Architecture": "Muundo wa Mzinga",
    "Langstroth 10-Frame": "Langstroth (Masega 10)",
    "Top Bar Hive (KTBH)": "Mzinga wa KTBH (Pau za Juu)",
    "Dadant 12-Frame": "Dadant (Masega 12)",
    "Warre Hive": "Mzinga wa Warré",
    "Brood Chamber Frames (Owner Count)": "Masega ya Mabuu (Uliyohesabu)",
    "e.g. 6 (or leave blank)": "mfano 6 (au acha wazi)",
    "Honey / Food Frames": "Masega ya Asali / Chakula",
    "e.g. 4 (optional)": "mfano 4 (hiari)",
    "Enter the audited brood frames if known. If you haven't counted or added this yet, leave blank and it will not be shown.":
      "Weka idadi ya masega ya mabuu kama umehesabu. Kama bado, acha wazi.",
    "Queen Status & Breeding Details": "Hali ya Malkia",
    "Queen Present?": "Malkia Yupo?",
    "✓ Queen Present (Queenright)": "✓ Malkia Yupo",
    "✕ Queenless": "✕ Hana Malkia",
    "Breeding Year": "Mwaka wa Malkia",
    "Colony Strength & Operational Availability": "Nguvu ya Kundi na Matumizi",
    "Strong (8–10 Frames)": "Imara (Masega 8–10)",
    "Moderate (5–7 Frames)": "Wastani (Masega 5–7)",
    "Weak / Nucleus (<5 Frames)": "Dhaifu / Kundi Dogo (<Masega 5)",
    "Very Strong (>10 Frames)": "Imara Sana (>Masega 10)",
    "Critical (<3 Frames)": "Hatari (<Masega 3)",
    "Colony Availability": "Matumizi ya Mzinga",
    "Dedicated Honey Production": "Uzalishaji wa Asali",
    "Pollination Contracts": "Uchavushaji wa Mazao",
    "Queen Rearing & Breeding": "Uleaji wa Malkia",
    "Splits & Nucleus Production": "Kugawanya Makundi Mapya",
    "Under Quarantine": "Chini ya Karantini",
    "Wintering / Seasonal Rest": "Mapumziko ya Msimu",
    "Pair IoT Device / Sensor (Optional)": "Unganisha Kihisi (Hiari)",
    "Select Device Category:": "Chagua Aina ya Kifaa:",
    "Device Hardware Type:": "Aina ya Kifaa:",
    "Scan QR or Enter Code (Weight Scales, VitalSensors, etc.):":
      "Changanua QR au Andika Namba (Mizani, VitalSensor, n.k.):",
    "Save Changes": "Hifadhi Mabadiliko",
    "Please enter a batch code": "Tafadhali weka namba ya fungu",
    "Edit Harvest Batch": "Hariri Mavuno",
    "Yield (kg)": "Mavuno (kg)",
    "Harvest Date": "Tarehe ya Mavuno",
    "Botanical Honey Type": "Aina ya Maua ya Asali",
    "Moisture %": "Unyevu %",
    "Edit Certified Harvest Batch": "Hariri Mavuno Rasmi",
    "Honey Type": "Aina ya Asali",
    "Yield Quantity (kg)": "Kiasi (kg)",
    "Color Grade": "Rangi ya Asali",
    "Quality Standard": "Kiwango cha Ubora",
    "Water White": "Nyeupe Kama Maji",
    "Extra White": "Nyeupe Zaidi",
    "Extra Light Amber": "Kahawia Nyepesi Sana",
    "Light Amber": "Kahawia Nyepesi",
    "Amber": "Kahawia ya Dhahabu",
    "Dark Amber": "Kahawia Nzito",
    "Export Grade A Raw (<18%)": "Daraja A ya Mauzo Nje (Unyevu <18%)",
    "Standard Grade A Raw (18-20%)": "Daraja A ya Kawaida (18–20%)",
    "Grade B Industrial (>20%)": "Daraja B ya Viwandani (>20%)",

    // Apiary Detail Modal & Main Page
    "Hive code is required": "Jina au namba ya mzinga inahitajika",
    "Please enter a valid harvest quantity in kg": "Tafadhali weka kiasi sahihi cha mavuno (kg)",
    "Harvest record deleted": "Kumbukumbu ya mavuno imefutwa",
    "Harvest record updated": "Kumbukumbu ya mavuno imesasishwa",
    "Back to Apiary Stations": "Rudi Kwenye Mashamba",
    "Back to Apiaries": "Rudi Kwenye Mashamba",
    "Edit Apiary": "Hariri Shamba",
    "Delete Apiary": "Futa Shamba",
    "Delete this apiary station": "Futa shamba hili la nyuki",
    "Live Weather Synced": "Hali ya Hewa Imesasishwa",
    "Refresh live weather for this location": "Sasisha hali ya hewa ya eneo hili",
    "Forage & Flora": "Maua na Malisho",
    "Scheduled Tasks": "Kazi Zilizopangwa",
    "Cards": "Kadi",
    "Table": "Jedwali",
    "Scheduled Apiary Tasks & Inspections": "Kazi na Ukaguzi Uliopangwa",
    "Varroa Mite Treatment Check": "Kagua Matibabu ya Kupe (Varroa)",
    "Due Today": "Leo",
    "Super Honey Box Addition": "Ongeza Sanduku la Asali",
    "In 2 Days": "Baada ya Siku 2",
    "Standby stands": "Mizinga Wazi",
    "Paired sensors": "Vihisi Vilivyounganishwa",
    "Filtered by frame architecture": "Imechuja kwa idadi ya masega",
    "Apiary Target & Hive Identification": "Shamba na Jina la Mzinga",
    "Hive Code / Tag": "Jina / Namba ya Mzinga",
    "Hive Construction Architecture": "Aina ya Mzinga",
    "Langstroth 8-Frame": "Langstroth (Masega 8)",
    "Commercial Deep 12-Frame": "Mzinga Mkubwa (Masega 12)",
    "Top Bar Hive (Kenya Top Bar)": "Mzinga wa KTBH (Pau za Juu)",
    "Colony Status": "Hali ya Kundi",
    "Active Producing Colony": "Mzinga Una Nyuki",
    "Standby Stand (Awaiting Swarm)": "Mzinga Wazi (Unasubiri Nyuki)",
    "Hive Frame Configuration (8 – 12 Frame Standard)":
      "Idadi ya Masega (8 – 12)",
    "Queen Presence & Breeding Data": "Hali ya Malkia",
    "Queen Present & Active": "Malkia Yupo na Ana Afya",
    "Queen Breeding Year": "Mwaka wa Malkia",
    "Queen Marking & Origin": "Alama na Asili ya Malkia",
    "IoT Hardware Sensor Pairing": "Unganisha Kihisi cha Mzinga",
    "Sensor Serial / IoT Device ID": "Namba ya Kihisi",
    "e.g. BY-KBZ-001 (Leave empty for physical ledger)":
      "mfano BY-KBZ-001 (Acha wazi kama huna kihisi)",
    "Bound to hardware IoT device": "Imeunganishwa na kihisi",
    "Physical inspection ledger tracking (0 Connected)":
      "Ukaguzi wa mkono (Hakuna vihisi)",
    "Update Hive Colony": "Sasisha Mzinga",
    "Save Hive Colony": "Hifadhi Mzinga",
    "Search hive (e.g. beeyield 003)...": "Tafuta mzinga (mfano beeyield 003)...",
    "Paired": "Imeunganishwa",
    "Not Connected": "Haijaunganishwa",
    "Measurement: Real-time Data Synced": "Kipimo: Kihisi Kinafanya Kazi",
    "Measurement: No device connected": "Kipimo: Hakuna kihisi",
    "Quick Tools": "Zana za Haraka",
    "Syrup Calculator for this hive": "Kikokotoo cha sharubati kwa mzinga huu",
    "FrameSense AI comb analysis for this hive": "Uchambuzi wa sega wa FrameSense AI",
    "Edit hive colony": "Hariri mzinga",
    "Open full hive data screen": "Fungua ukurasa kamili wa mzinga",
    "Toggle drawer preview": "Onyesha au ficha maelezo mafupi",
    "More": "Zaidi",
    "Colony strength": "Nguvu ya kundi",
    "Colony state": "Hali ya kundi",
    "Healthy (Monitored)": "Afya Njema (Kihisi)",
    "Healthy (Visual)": "Afya Njema (Ukaguzi wa Macho)",
    "Temperature in hive": "Joto ndani ya mzinga",
    "No Sensor": "Hakuna Kihisi",
    "Frame Architecture": "Idadi ya Masega",
    "Langstroth standard": "Kiwango cha Langstroth",
    "Hive Type": "Aina ya Mzinga",
    "Movable frames": "Masega yanayohamishika",
    "Queen Status": "Hali ya Malkia",
    "Queenless / Standby": "Hana Malkia / Wazi",
    "Laying worker verified": "Utagaji umethibitishwa",
    "Hardware Data": "Taarifa za Kihisi",
    "Active Link": "Imeunganishwa",
    "0 Connected": "0 Vimeunganishwa",
    "Outside Temp:": "Joto la Nje:",
    "Audit Record:": "Kumbukumbu ya Ukaguzi:",
    "Log Harvest Batch": "Rekodi Mavuno",
    "Date": "Tarehe",
    "Floral Variety": "Aina ya Maua",
    "Moisture (% RH)": "Unyevu (%)",
    "Save Batch": "Hifadhi Mavuno",
    "Batch removed": "Fungu limeondolewa",
    "Remove batch": "Ondoa fungu",
    "No individual harvest batches recorded yet for this stand.":
      "Bado hakuna mavuno yaliyorekodiwa kwa mzinga huu.",
    "Edit Hive": "Hariri Mzinga",
    "Delete hive": "Futa mzinga",
    "Previous": "Iliyopita",
    "Architecture": "Muundo",
    "Queen Present": "Malkia Yupo",
    "Harvests Logged": "Mavuno",
    "Inspection Status": "Ukaguzi",
    "Actions": "Vitendo",
    "Click to toggle inline hive details": "Gusa kuona au kuficha maelezo ya mzinga",
    "0 Batches": "Mafungu 0",
    "Open full hive details modal": "Fungua maelezo kamili ya mzinga",
    "Toggle inline details": "Onyesha maelezo",
    "Drawer": "Maelezo",
    "Edit hive inline": "Hariri mzinga",
    "Health Status:": "Afya:",
    "No Sensors": "Hakuna Vihisi",
    "IoT Hardware Devices & Data Gateways": "Vihisi na Vifaa vya Shamba",
    "Cross-Device Sync Active (Phone · Laptop · Tablet)":
      "Imesawazishwa Kwenye Simu, Kompyuta na Tableti",
    "0 connected devices · Operating under certified physical apiary inspection (Database & Cloud Synced)":
      "Hakuna vihisi vilivyounganishwa · Unatumia ukaguzi wa mkono (Taarifa zimehifadhiwa mtandaoni)",
    "Remove all connected sensors across phone, laptop, and tablet":
      "Ondoa vihisi vyote kwenye simu, kompyuta, na tableti",
    "Open Device Data & Pairing Tools": "Fungua Zana za Kuunganisha Vihisi",
    "Device Tools": "Zana za Vihisi",
    "Pair Hardware Device": "Unganisha Kihisi",
    "No Sensors Connected So Far": "Bado Hujasajili Kihisi",
    "All connected sensors have been fully cleared and verified. When you pair a new sensor, it will automatically synchronize across your phone, laptop, and tablet in real time.":
      "Vihisi vyote vimeondolewa. Ukiunganisha kihisi kipya, taarifa zake zitaonekana papo hapo kwenye simu, kompyuta na tableti yako.",
    "Open Measurement Tools": "Fungua Zana za Vipimo",
    "+ Pair VitalSensor or Scale": "+ Unganisha VitalSensor au Mizani",
    "Purge All Sensor Storage": "Futa Kumbukumbu Zote za Vihisi",
    "Physical Audits": "Ukaguzi wa Mkono",
    "Brood frames & queen health manually verified.":
      "Masega ya mabuu na afya ya malkia hukaguliwa kwa mkono.",
    "Acoustic Audits": "Ukaguzi wa Sauti",
    "Smartphone mic sound analysis supported without hardware.":
      "Unaweza kukagua sauti ya nyuki kwa simu yako bila kihisi cha ziada.",
    "Zero Ghost Data": "Takwimu Halisi Pekee",
    "No simulated or false hardware data displayed.":
      "Hakuna takwimu za kubuni zinazoonyeshwa.",
    "Flowering Season:": "Msimu wa Maua:",
    "Honey Aroma:": "Harufu ya Asali:",
    "Nectar Index:": "Kiwango cha Mbochi (Nekta):",
    "TOTAL HONEY HARVESTED": "JUMLA YA ASALI ILIYOVUNWA",
    "AVERAGE MOISTURE CONTENT": "WASTANI WA UNYEVU WA ASALI",
    "Export Grade A (< 18.0% Standard)": "Daraja A ya Mauzo Nje (< 18.0%)",
    "HONEY BOTANICAL CLASS": "AINA YA MAUA YA ASALI",
    "Raw Acacia & Wildflower": "Asali Mbichi ya Mgunga na Maua ya Porini",
    "Cold Extracted • Unheated": "Imevunwa Bila Kupasha Moto",
    "Certified Harvest Batches": "Mafungu Rasmi ya Mavuno",
    "Traceable to BeeYield Apiary in Kibwezi Kenya":
      "Inafuatiliwa hadi Shamba la Nyuki la BeeYield Kibwezi, Kenya",
    "Moisture": "Unyevu",
    "Quality Certification": "Cheti cha Ubora",
    "Edit Harvest Record": "Hariri Mavuno",
    "Cert": "Cheti",
    "Delete Harvest Record": "Futa Mavuno",
    "Scan Sensor Hardware QR": "Changanua QR ya Kihisi",
    "Syncing live weather...": "Inasasisha hali ya hewa...",
    "Outside Hive Temp": "Joto Nje ya Mzinga",
    "Spray": "Kupiga Dawa",
    "Awaiting live weather": "Inasubiri hali ya hewa",
    "24-Hour Microclimate Forecast": "Utabiri wa Saa 24",
    "5-Day Forecast": "Utabiri wa Siku 5",
    "Delete apiary": "Futa shamba",
    "Delete": "Futa",
    "View Details": "Tazama Maelezo",
    "No apiary records found in file. Include a 'name' column.":
      "Hakuna mashamba yaliyopatikana kwenye faili. Hakikisha kuna safu ya 'name'.",
    "Failed to import apiary records": "Imeshindwa kuleta taarifa za mashamba",
    "Could not fetch GPS. Retaining current coordinates.":
      "Haikuweza kupata GPS. Mahali pa awali pamehifadhiwa.",
    "Live weather successfully synchronized from Weather API":
      "Hali ya hewa imesasishwa kikamilifu",
    "Live GPS coordinates detected & synced across your apiaries":
      "Eneo la GPS limepatikana na kusasishwa kwenye mashamba yako",
    "Please enter an apiary name": "Tafadhali weka jina la shamba",
    "Apiary details updated successfully": "Taarifa za shamba zimesasishwa",
    "BeeYield • Apiary Stations": "BeeYield • Mashamba ya Nyuki",
    "Timothy's BeeYield Apiary Stations": "Mashamba ya Nyuki ya Timothy",
    "Open-Meteo Live API": "Hali ya Hewa (Open-Meteo)",
    "Click any apiary to view user-synced hives, botanical forage ecosystem, and verified honey harvests":
      "Gusa shamba lolote kuona mizinga, maua ya malisho, na mavuno ya asali",
    "Import apiary records from CSV or JSON": "Leta mashamba kutoka faili ya CSV au JSON",
    "Importing...": "Inaleta...",
    "Import Records": "Leta Taarifa",
    "Refresh Live Weather from API": "Sasisha Hali ya Hewa",
    "Add Apiary": "Ongeza Shamba",
    "Managed Apiaries": "Mashamba Yako",
    "Active foraging sites": "Maeneo hai ya malisho",
    "Active Hives": "Mizinga Hai",
    "Total Coverage": "Ukubwa wa Eneo",
    "Pollination radius": "Umbali wa uchavushaji",
    "Current Weather": "Hali ya Hewa Sasa",
    "Open-Meteo Synced": "Hali ya Hewa ya Sasa",
    "Search apiary, location, forage flora...": "Tafuta shamba, eneo, au maua...",
    "No apiaries found": "Hakuna mashamba yaliyopatikana",
    "Try adjusting your search query or add a new apiary station.":
      "Badilisha neno la utafutaji au ongeza shamba jipya la nyuki.",
  },

  patterns: [
    // --- Apiary Form & GPS ---
    {
      regex: /^Found:\s*(.+)$/i,
      replace: (m) => `Imepatikana: ${m[1]}`,
    },
    {
      regex: /^Synced to live GPS:\s*(.+)$/i,
      replace: (m) => `GPS imepatikana: ${m[1]}`,
    },
    {
      regex: /^Could not detect GPS:\s*(.+)$/i,
      replace: (m) => `Haikuweza kupata GPS: ${m[1]}`,
    },
    {
      regex: /^GPS synced & updated:\s*(.+)$/i,
      replace: (m) => `GPS imesasishwa: ${m[1]}`,
    },
    {
      regex: /^Geolocation error:\s*(.+)$/i,
      replace: (m) => `Hitilafu ya GPS: ${m[1]}`,
    },
    {
      regex: /^Site topography & weather synced \((.+)\)$/i,
      replace: (m) => `Mwinuko na hali ya hewa ya eneo vimesasishwa (${m[1]})`,
    },

    // --- Weather App Dynamic Labels & Readings ---
    {
      regex: /^Remove\s+(.+)$/,
      replace: (m) => `Ondoa ${m[1]}`,
    },
    {
      regex: /^·\s*(\d+(?:\.\d+)?)m asl$/i,
      replace: (m) => `· Mwinuko ${m[1]}m`,
    },
    {
      regex: /^Real feel\s+(.+)$/i,
      replace: (m) => `Joto linalohisiwa ${m[1]}`,
    },
    {
      regex: /^Feels\s+(.+)$/i,
      replace: (m) => `Inahisiwa ${m[1]}`,
    },
    {
      regex: /^(\d+(?:\.\d+)?)h wet$/i,
      replace: (m) => `Saa ${m[1]} za mvua`,
    },
    {
      regex: /^Gusts\s+(\d+(?:\.\d+)?)\s*km\/h$/i,
      replace: (m) => `Upepo mkali ${m[1]} km/h`,
    },
    {
      regex: /^Surface\s+(\d+)\s*hPa$/i,
      replace: (m) => `Shinikizo chini ${m[1]} hPa`,
    },
    {
      regex: /^(\d+(?:\.\d+)?)\s*hPa MSL(?:\s*\(([^)]+)\))?$/i,
      replace: (m) => `${m[1]} hPa${m[2] ? ` (${m[2]})` : ""}`,
    },
    {
      regex: /^(.+)\s*·\s*(\d+)h good$/i,
      replace: (m) => `${m[1]} · Saa ${m[2]} nzuri`,
    },
    {
      regex: /^(\d+)h marginal$/i,
      replace: (m) => `Saa ${m[1]} za wastani`,
    },
    {
      regex: /^(\d+)h ok$/i,
      replace: (m) => `Saa ${m[1]} salama`,
    },
    {
      regex: /^Heat stress:\s*(\d+)h$/i,
      replace: (m) => `Joto kali: saa ${m[1]}`,
    },
    {
      regex: /^Balance:\s*([+-]?\d+(?:\.\d+)?)\s*mm$/i,
      replace: (m) => `Salio la maji: ${m[1]} mm`,
    },
    {
      regex: /^Bal\s+([+-]?\d+(?:\.\d+)?)\s*mm$/i,
      replace: (m) => `Maji ${m[1]} mm`,
    },
    {
      regex: /^Water bal\s+([+-]?\d+(?:\.\d+)?)\s*mm$/i,
      replace: (m) => `Salio la maji ${m[1]} mm`,
    },
    {
      regex: /^(Low|Moderate|Medium|High|Very High)\s+risk$/i,
      replace: (m) => {
        const map: Record<string, string> = {
          low: "Hatari ndogo",
          moderate: "Hatari ya wastani",
          medium: "Hatari ya wastani",
          high: "Hatari kubwa",
          "very high": "Hatari kubwa sana",
        };
        return map[m[1].toLowerCase()] || `Hatari ya ${m[1]}`;
      },
    },
    {
      regex: /^Leaf wet:\s*(\d+)h today$/i,
      replace: (m) => `Umande wa majani: saa ${m[1]} leo`,
    },
    {
      regex: /^80m canopy:\s*(\d+(?:\.\d+)?)\s*km\/h$/i,
      replace: (m) => `Upepo juu (80m): ${m[1]} km/h`,
    },
    {
      regex: /^Moisture\s+(\d+)%\s*\((3–9cm|top)\)$/i,
      replace: (m) =>
        `Unyevu ${m[1]}% (${m[2].toLowerCase() === "top" ? "juu" : "3–9 sm"})`,
    },
    {
      regex: /^·\s*(\d+(?:\.\d+)?)h daylight$/i,
      replace: (m) => `· Saa ${m[1]} za mchana`,
    },
    {
      regex: /^·\s*(\d+(?:\.\d+)?)h sun$/i,
      replace: (m) => `· Saa ${m[1]} za jua`,
    },

    // --- Daily Pollination Weather Banner ---
    {
      regex: /^Daily Pollination Weather\s*·\s*(.+)$/i,
      replace: (m) => `Hali ya Hewa ya Uchavushaji · ${m[1]}`,
    },
    {
      regex: /^Live Weather \((.+)\)$/i,
      replace: (m) => `Hali ya Hewa Sasa (${m[1]})`,
    },
    {
      regex: /^\/\s*(\d+(?:\.\d+)?)h day$/i,
      replace: (m) => `/ saa ${m[1]} za mchana`,
    },
    {
      regex: /^(Optimal|Moderate|Restricted)\s+bee flight \(modeled\)$/i,
      replace: (m) => {
        const map: Record<string, string> = {
          optimal: "Muda bora wa nyuki kuruka (kadirio)",
          moderate: "Kuruka kwa wastani (kadirio)",
          restricted: "Hali ngumu ya kuruka (kadirio)",
        };
        return map[m[1].toLowerCase()] || `Kuruka kwa nyuki (${m[1]})`;
      },
    },
    {
      regex: /^Soil\s+(\d+)%$/i,
      replace: (m) => `Udongo ${m[1]}%`,
    },
    {
      regex: /^(\d+)%\s+rain$/i,
      replace: (m) => `Mvua ${m[1]}%`,
    },
    {
      regex: /^Pressure\s+(rising|falling|steady|falling fast|rising fast)$/i,
      replace: (m) => {
        const map: Record<string, string> = {
          rising: "Shinikizo la hewa linapanda",
          falling: "Shinikizo la hewa linashuka",
          steady: "Shinikizo la hewa limetulia",
          "falling fast": "Shinikizo la hewa linashuka haraka",
          "rising fast": "Shinikizo la hewa linapanda haraka",
        };
        return map[m[1].toLowerCase()] || `Shinikizo ${m[1]}`;
      },
    },
    {
      regex: /^(\d+(?:\.\d+)?)h flight\s*·\s*(\d+(?:\.\d+)?)mm$/i,
      replace: (m) => `Saa ${m[1]} kuruka · ${m[2]}mm`,
    },
    {
      regex: /^(\d+(?:\.\d+)?)h flight$/i,
      replace: (m) => `Saa ${m[1]} za kuruka`,
    },
    {
      regex: /^Sun\s+(\d{1,2}:\d{2})–(\d{1,2}:\d{2})$/,
      replace: (m) => `Jua ${m[1]}–${m[2]}`,
    },
    {
      regex: /^Per-Hive Daily Weather Data Points \((\d+)\s+Hives?\)$/i,
      replace: (m) =>
        `Hali ya Hewa kwa Kila Mzinga (${m[1]} ${Number(m[1]) === 1 ? "Mzinga" : "Mizinga"})`,
    },
    {
      regex: /^\+(\d+)\s+additional hives in this apiary receiving the same daily weather attribution\.$/i,
      replace: (m) =>
        `+Mizinga ${m[1]} zaidi katika shamba hili inatumia hali hii ya hewa.`,
    },

    // --- Site Microclimate & Topography Banner ---
    {
      regex: /^Live Site Microclimate, Topography & Anomaly Guard\s*·\s*(.+)$/i,
      replace: (m) => `Hali ya Hewa, Mwinuko na Tahadhari za Eneo · ${m[1]}`,
    },
    {
      regex: /^Lapse\s+([+-]?\d+(?:\.\d+)?)°C$/i,
      replace: (m) => `Tofauti ya joto ${m[1]}°C`,
    },
    {
      regex: /^Terrain\s*×(\d+(?:\.\d+)?)$/i,
      replace: (m) => `Mwinuko ×${m[1]}`,
    },
    {
      regex: /^(\d+)\s+active anomal(?:y|ies)$/i,
      replace: (m) =>
        Number(m[1]) === 1 ? "Tahadhari 1" : `Tahadhari ${m[1]}`,
    },

    // --- BeeYield Hives View & Table ---
    {
      regex: /^Hive Colony Detail:\s*(.+)$/i,
      replace: (m) => `Maelezo ya Mzinga: ${m[1]}`,
    },
    {
      regex: /^(\d+)\s+Active$/i,
      replace: (m) => `${m[1]} Hai`,
    },
    {
      regex: /^Colonies\s*\((\d+)\)$/i,
      replace: (m) => `Mizinga (${m[1]})`,
    },
    {
      regex: /^Active\s*\((\d+)\)$/i,
      replace: (m) => `Hai (${m[1]})`,
    },
    {
      regex: /^Standby\s*\((\d+)\)$/i,
      replace: (m) => `Wazi (${m[1]})`,
    },
    {
      regex: /^IoT Devices\s*\((\d+)\)$/i,
      replace: (m) => `Vihisi (${m[1]})`,
    },
    {
      regex: /^All Frame Sizes\s*\((\d+)\)$/i,
      replace: (m) => `Masega Yote (${m[1]})`,
    },
    {
      regex: /^Hive:\s*(.+)$/i,
      replace: (m) => `Mzinga: ${m[1]}`,
    },
    {
      regex: /^HIVE:\s*(.+)$/,
      replace: (m) => `MZINGA: ${m[1]}`,
    },
    {
      regex: /^(\d+)\s+frames\s*\((.+)\)$/i,
      replace: (m) => `Masega ${m[1]} (${m[2]})`,
    },
    {
      regex: /^(\d+)\s+frames?$/i,
      replace: (m) => `Masega ${m[1]}`,
    },
    {
      regex: /^(\d+(?:\.\d+)?)\s*kg harvested\s*\((\d+)\s+batch(?:es)?\)$/i,
      replace: (m) =>
        `Kilo ${m[1]} zimevunwa (mafungu ${m[2]})`,
    },
    {
      regex: /^(\d+(?:\.\d+)?)\s*kg total\s*\((\d+)\s+batch(?:es)?\)$/i,
      replace: (m) => `Jumla kilo ${m[1]} (mafungu ${m[2]})`,
    },
    {
      regex: /^Hive\s+([A-Z0-9\-_]+)\s+deleted$/i,
      replace: (m) => `Mzinga ${m[1]} umefutwa`,
    },
    {
      regex: /^Hive\s+([A-Z0-9\-_]+)\s+updated successfully$/i,
      replace: (m) => `Mzinga ${m[1]} umesasishwa`,
    },
    {
      regex: /^Hive\s+([A-Z0-9\-_]+)\s+successfully deleted$/i,
      replace: (m) => `Mzinga ${m[1]} umefutwa`,
    },
    {
      regex: /^Hive\s+([A-Z0-9\-_]+)\s+registered in\s+(.+)$/i,
      replace: (m) => `Mzinga ${m[1]} umesajiliwa katika ${m[2]}`,
    },
    {
      regex: /^Routine Inspection — Hive\s+(.+)$/i,
      replace: (m) => `Ukaguzi wa Kawaida — Mzinga ${m[1]}`,
    },
    {
      regex: /^Flagged:\s*(.+)$/i,
      replace: (m) => `Tahadhari: ${m[1]}`,
    },
    {
      regex: /^Apisense Sensor\s+(.+)$/i,
      replace: (m) => `Kihisi cha Apisense ${m[1]}`,
    },
    {
      regex: /^(\d+)\s+hardware IoT devices streaming live data\s*·\s*Synced on phone, laptop, and tablet$/i,
      replace: (m) =>
        `Vihisi ${m[1]} vinatuma taarifa moja kwa moja · Vimesawazishwa kwenye simu, kompyuta na tableti`,
    },
    {
      regex: /^Observations and notes for hive #(.+)\.$/i,
      replace: (m) => `Uchunguzi na maelezo kwa mzinga #${m[1]}.`,
    },
    {
      regex: /^Segment\s+(\d+)\s+of\s+(\d+)$/i,
      replace: (m) => `Ukurasa ${m[1]} kati ya ${m[2]}`,
    },

    // --- Apisense Harvest Weight Card ---
    {
      regex: /^Season\s+(\d{4})$/i,
      replace: (m) => `Msimu wa ${m[1]}`,
    },
    {
      regex: /^Honey is ripening\s*·\s*(\d+)\s+of\s+(\d+)\s+monitored hives ready$/i,
      replace: (m) =>
        `Asali inakomaa · Mizinga ${m[1]} kati ya ${m[2]} iko tayari kuvunwa`,
    },
    {
      regex: /^Historical Season\s*·\s*All\s+(\d+)\s+monitored hives harvested$/i,
      replace: (m) => `Msimu Uliopita · Mizinga yote ${m[1]} imevunwa`,
    },
    {
      regex: /^Certified extraction records from Season\s+(\d{4})\.\s*Verified against Apisense data scales and refractometer logs\.$/i,
      replace: (m) =>
        `Kumbukumbu rasmi za mavuno ya Msimu wa ${m[1]}. Zimethibitishwa kwa mizani ya Apisense na kipimo cha unyevu.`,
    },
    {
      regex: /^since the start of the\s+(\d{4})\s+season$/i,
      replace: (m) => `tangu mwanzo wa msimu wa ${m[1]}`,
    },
    {
      regex: /^Confirmed honey since the start of the\s+(\d{4})\s+season$/i,
      replace: (m) => `Asali iliyothibitishwa tangu mwanzo wa msimu wa ${m[1]}`,
    },
    {
      regex: /^Scale devices detected weight drops of ~(\d+(?:\.\d+)?)\s*kg\.\s*How much of it was honey\?\s*Confirm the harvests in each hive's events\.$/i,
      replace: (m) =>
        `Mizani imegundua uzito umepungua kwa ~kilo ${m[1]}. Kiasi gani kilikuwa asali? Thibitisha mavuno kwenye kila mzinga.`,
    },
    {
      regex: /^Best-producing hives\s*•\s*(\d{4})$/i,
      replace: (m) => `Mizinga inayozalisha zaidi • ${m[1]}`,
    },
    {
      regex: /^Confirmed\s+(\d+(?:\.\d+)?)\s*kg harvest batch for\s+(.+)\.$/i,
      replace: (m) => `Mavuno ya kilo ${m[1]} yamethibitishwa kwa ${m[2]}.`,
    },
    {
      regex: /^~(\d+(?:\.\d+)?)\s*kg est\.$/i,
      replace: (m) => `~kilo ${m[1]} (kadirio)`,
    },

    // --- IoT Colony Health Status Card ---
    {
      regex: /^(.+)\s*·\s*No Telemetry Data$/i,
      replace: (m) => `${m[1]} · Hakuna Vihisi`,
    },
    {
      regex: /^(\d+)\s+Live Sensors?$/i,
      replace: (m) =>
        Number(m[1]) === 1 ? "Kihisi 1 Hai" : `Vihisi ${m[1]} Hai`,
    },
    {
      regex: /^Synced\s+(.+)$/i,
      replace: (m) => `Imesasishwa ${m[1]}`,
    },

    // --- Frame Accounting Ledger Card ---
    {
      regex: /^Every frame across\s+(\d+)\s+IoT-synced hives?\s+accounted for\s*·\s*Grade-A standard ≥ 8 bee frames & ≥ 4 brood frames \(Delaplane & Mayer 2000\)$/i,
      replace: (m) =>
        `Kila sega katika ${Number(m[1]) === 1 ? "mzinga 1 wenye kihisi" : `mizinga ${m[1]} yenye vihisi`} limehesabiwa · Kiwango cha Daraja A ni angalau masega 8 ya nyuki na masega 4 ya mabuu`,
    },
    {
      regex: /^FPA Target Met \(\+(\d+(?:\.\d+)?)\s*fr surplus\)$/i,
      replace: (m) => `Lengo la Masega Limefikiwa (Ziada +${m[1]})`,
    },
    {
      regex: /^(\d+(?:\.\d+)?)\s+Effective Frames Short$/i,
      replace: (m) => `Upungufu wa Masega ${m[1]}`,
    },
    {
      regex: /^\/\s*(\d+)\s+slots$/i,
      replace: (m) => `/ nafasi ${m[1]}`,
    },
    {
      regex: /^(\d+(?:\.\d+)?)\s*fr$/i,
      replace: (m) => `masega ${m[1]}`,
    },
    {
      regex: /^(\d+)\s+fewer boxes$/i,
      replace: (m) => `masanduku ${m[1]} pungufu`,
    },
    {
      regex: /^(\d+)\/(\d+)\s+Grade-A$/i,
      replace: (m) => `${m[1]}/${m[2]} Daraja A`,
    },
    {
      regex: /^Total\s*\((\d+)\s+Hives?\)$/i,
      replace: (m) => `Jumla (Mizinga ${m[1]})`,
    },
    {
      regex: /^(\d+)A\s*\/\s*(\d+)\s+below$/i,
      replace: (m) => `${m[1]} Daraja A / ${m[2]} chini`,
    },
    {
      regex: /^Decrease bee frames for\s+(.+)$/i,
      replace: (m) => `Punguza masega ya nyuki kwa ${m[1]}`,
    },
    {
      regex: /^Increase bee frames for\s+(.+)$/i,
      replace: (m) => `Ongeza masega ya nyuki kwa ${m[1]}`,
    },
    {
      regex: /^Decrease brood frames for\s+(.+)$/i,
      replace: (m) => `Punguza masega ya mabuu kwa ${m[1]}`,
    },
    {
      regex: /^Increase brood frames for\s+(.+)$/i,
      replace: (m) => `Ongeza masega ya mabuu kwa ${m[1]}`,
    },

    // --- ApiariesPage Dynamic Strings ---
    {
      regex: /^Hives\s*\((\d+)\)$/i,
      replace: (m) => `Mizinga (${m[1]})`,
    },
    {
      regex: /^Harvests\s*\((\d+(?:\.\d+)?)\s*kg\)$/i,
      replace: (m) => `Mavuno (${m[1]} kg)`,
    },
    {
      regex: /^Colony Directory\s*\((\d+)\)$/i,
      replace: (m) => `Mizinga (${m[1]})`,
    },
    {
      regex: /^Feeding Ledger\s*\((\d+)\)$/i,
      replace: (m) => `Ulishaji (${m[1]})`,
    },
    {
      regex: /^Scan History\s*\((\d+)\)$/i,
      replace: (m) => `Historia ya Picha (${m[1]})`,
    },
    {
      regex: /^Notes Ledger\s*\((\d+)\)$/i,
      replace: (m) => `Maelezo (${m[1]})`,
    },
    {
      regex: /^Showing\s+(\d+)\s+of\s+(\d+)\s+hives$/i,
      replace: (m) => `Inaonyesha mizinga ${m[1]} kati ya ${m[2]}`,
    },
    {
      regex: /^(\d+)\s+Hives Total$/i,
      replace: (m) => `Jumla ya Mizinga ${m[1]}`,
    },
    {
      regex: /^(\d+)\s+User Hives Logged$/i,
      replace: (m) => `Mizinga ${m[1]} Imesajiliwa`,
    },
    {
      regex: /^(\d+)\s+Hives$/i,
      replace: (m) => `Mizinga ${m[1]}`,
    },
    {
      regex: /^\((\d+(?:\.\d+)?)\s+Acres\)$/i,
      replace: (m) => `(Ekari ${m[1]})`,
    },
    {
      regex: /^(\d+(?:\.\d+)?)\s+Ac$/i,
      replace: (m) => `Ekari ${m[1]}`,
    },
    {
      regex: /^(\d+)\s+Total Logged Capacity$/i,
      replace: (m) => `Uwezo wa Mizinga ${m[1]}`,
    },
    {
      regex: /^Harvest Extractions\s*\((\d+)\s+batches\)$/i,
      replace: (m) => `Mavuno ya Asali (mafungu ${m[1]})`,
    },
    {
      regex: /^Across\s+(\d+)\s+Verified Harvest Cycles$/i,
      replace: (m) => `Katika Mizunguko ${m[1]} ya Mavuno`,
    },
    {
      regex: /^Synced:\s*(.+)$/i,
      replace: (m) => `Imesasishwa: ${m[1]}`,
    },
    {
      regex: /^Sync:\s*(.+)$/i,
      replace: (m) => `Imesawazishwa: ${m[1]}`,
    },
    {
      regex: /^Mounted to:\s*(.+)$/i,
      replace: (m) => `Imefungwa kwenye: ${m[1]}`,
    },
    {
      regex: /^Paired\s*\((.+)\)$/i,
      replace: (m) => `Imeunganishwa (${m[1]})`,
    },
    {
      regex: /^Present\s*\(Marked\s+(\d{4})\)$/i,
      replace: (m) => `Yupo (Alama ya ${m[1]})`,
    },
    {
      regex: /^Edit Hive\s+(.+)$/i,
      replace: (m) => `Hariri Mzinga ${m[1]}`,
    },
    {
      regex: /^Editing hive:\s*(.+)$/i,
      replace: (m) => `Inahariri mzinga: ${m[1]}`,
    },
    {
      regex: /^Register new hive colony in\s+(.+)$/i,
      replace: (m) => `Sajili mzinga mpya katika ${m[1]}`,
    },
    {
      regex: /^Record New (?:Certified )?Extraction for\s+(.+)$/i,
      replace: (m) => `Rekodi Mavuno Mapya kwa ${m[1]}`,
    },
    {
      regex: /^Inspection Date:\s*(.+)$/i,
      replace: (m) => `Tarehe ya Ukaguzi: ${m[1]}`,
    },
    {
      regex: /^No physical inspection recorded for\s+(.+)\s+yet\.$/i,
      replace: (m) => `Bado hakuna ukaguzi uliorekodiwa kwa ${m[1]}.`,
    },
    {
      regex: /^No feeding records yet for\s+(.+)$/i,
      replace: (m) => `Bado hakuna rekodi za ulishaji kwa ${m[1]}`,
    },
    {
      regex: /^No notes logged yet for\s+(.+)$/i,
      replace: (m) => `Bado hakuna maelezo kwa ${m[1]}`,
    },
    {
      regex: /^Log Observation for\s+(.+)$/i,
      replace: (m) => `Rekodi Uchunguzi kwa ${m[1]}`,
    },
    {
      regex: /^Record Nutritional Feed to\s+(.+)$/i,
      replace: (m) => `Rekodi Ulishaji kwa ${m[1]}`,
    },
    {
      regex: /^Log\s+(.+)\s+L\s+\((.+)\)\s+feeding to\s+(.+)$/i,
      replace: (m) => `Rekodi ulishaji wa lita ${m[1]} (${m[2]}) kwa ${m[3]}`,
    },
    {
      regex: /^Back to\s+(.+)$/i,
      replace: (m) => `Rudi kwenye ${m[1]}`,
    },
    {
      regex: /^Verified\s+(\d+)\s+Brood Frames$/i,
      replace: (m) => `Masega ${m[1]} ya Mabuu Yamethibitishwa`,
    },
    {
      regex: /^(\d+)\s+covered brood comb frames verified in active hive cavity$/i,
      replace: (m) => `Masega ${m[1]} yenye mabuu yaliyofunikwa yamethibitishwa`,
    },
    {
      regex: /^Paired sensor:\s*(.+)$/i,
      replace: (m) => `Kihisi kimeunganishwa: ${m[1]}`,
    },
    {
      regex: /^Scanned hardware code:\s*(.+)$/i,
      replace: (m) => `Namba ya kifaa imechanganuliwa: ${m[1]}`,
    },
    {
      regex: /^Pair Sensor to\s+(.+)$/i,
      replace: (m) => `Unganisha Kihisi Kwenye ${m[1]}`,
    },
    {
      regex: /^Register & Pair IoT Device —\s*(.+)$/i,
      replace: (m) => `Sajili na Unganisha Kihisi — ${m[1]}`,
    },
    {
      regex: /^Fetching live climate for\s+(.+)\.\.\.$/i,
      replace: (m) => `Inapakia hali ya hewa ya ${m[1]}...`,
    },
    {
      regex: /^(\d+(?:\.\d+)?)°C Outside Hive Temp \((.+)\)$/i,
      replace: (m) => `Joto Nje ya Mzinga ${m[1]}°C (${m[2]})`,
    },
    {
      regex: /^(\d+)\s+connected hardware IoT devices in\s+(.+)\s*·\s*Real-time synchronized across all screens$/i,
      replace: (m) =>
        `Vihisi ${m[1]} vimeunganishwa katika ${m[2]} · Vimesawazishwa kwenye vifaa vyote`,
    },
    {
      regex: /^(.+)'s BeeYield Apiary Stations$/i,
      replace: (m) => `Mashamba ya Nyuki ya ${m[1]}`,
    },
    {
      regex: /^Imported\s+(\d+)\s+apiary record\(s\) into your dashboard$/i,
      replace: (m) => `Mashamba ${m[1]} yameletwa kwenye dashibodi yako`,
    },
    {
      regex: /^Deleted apiary "(.+)"$/i,
      replace: (m) => `Shamba la nyuki "${m[1]}" limefutwa`,
    },
    {
      regex: /^Inspection recorded for\s+(.+)$/i,
      replace: (m) => `Ukaguzi umerekodiwa kwa ${m[1]}`,
    },
    {
      regex: /^Logged\s+(\d+(?:\.\d+)?)\s*kg (?:honey )?harvest(?: batch)?(?: for\s+(.+))?$/i,
      replace: (m) =>
        m[2]
          ? `Mavuno ya kilo ${m[1]} yamerekodiwa kwa ${m[2]}`
          : `Mavuno ya asali ya kilo ${m[1]} yamerekodiwa`,
    },
    {
      regex: /^Logged\s+(\d+(?:\.\d+)?)\s*L\s*\((.+)\)\s*syrup feed for\s+(.+)$/i,
      replace: (m) => `Ulishaji wa sharubati wa lita ${m[1]} (${m[2]}) umerekodiwa kwa ${m[3]}`,
    },
    {
      regex: /^Colony strength updated:\s*(\d+)\s+frames$/i,
      replace: (m) => `Nguvu ya kundi imesasishwa: masega ${m[1]}`,
    },
    {
      regex: /^(\d+)\s+batch\(es\)\s*·\s*(.+)$/i,
      replace: (m) => `Mafungu ${m[1]} · ${m[2]}`,
    },
  ],
};
