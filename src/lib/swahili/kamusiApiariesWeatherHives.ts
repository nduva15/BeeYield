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
    "Site Intelligence": "Ujasusi wa Eneo la Shamba",
    "Site": "Eneo",
    "Operational data for this location.": "Taarifa za uendeshaji kwa eneo hili.",
    "Interactive": "Mwingiliano",
    "Analytics": "Uchambuzi wa Takwimu",
    "TOTAL UNITS": "JUMLA YA MIZINGA",
    "Healthy": "Afya Njema",
    "Alerts": "Tahadhari",
    "Critical": "Hatari Kubwa",
    "AREA (AC)": "ENEO (EKARI)",
    "No synthetic charts. Add real data/harvest data to populate analytics.":
      "Hakuna chati bandia. Ongeza takwimu halisi au za mavuno ili kujaza uchambuzi.",
    "Asset Matrix": "Mpangilio wa Mizinga",
    "High-Density Grid": "Mpangilio wa Msongamano wa Juu",
    "Grid view": "Mwonekano wa Gridi",
    "List view": "Mwonekano wa Orodha",
    "No hives yet": "Hakuna mizinga bado",
    "Hive": "Mzinga",
    "Devices": "Vifaa",
    "Device management": "Usimamizi wa vifaa",
    "Add hive": "Ongeza Mzinga",
    "Deleting location...": "Inafuta eneo...",
    "Location deleted.": "Eneo limefutwa.",
    "Could not delete. Please try again.": "Haikuweza kufuta. Tafadhali jaribu tena.",
    "Edit Location": "Hariri Eneo",
    "Add New Location": "Ongeza Eneo Jipya",
    "Register your first apiary before entering the dashboard.":
      "Sajili shamba lako la kwanza la nyuki kabla ya kuingia kwenye ubao wa udhibiti.",

    // =========================================================================
    // 2. APIARY FORM (ApiaryForm.tsx)
    // =========================================================================
    "Pivot moved to searched location.": "Alama ya ramani imehamishwa hadi eneo ulilotafuta.",
    "Location not found. Try a different name.": "Eneo halikupatikana. Jaribu jina jingine.",
    "Search failed. Check your connection.": "Utafutaji umeshindwa. Kagua muunganisho wako wa mtandao.",
    "Please enter a location name.": "Tafadhali weka jina la eneo.",
    "Saving location...": "Inahifadhi eneo...",
    "Location updated successfully": "Eneo limesasishwa kikamilifu",
    "New location registered!": "Eneo jipya limesajiliwa!",
    "Could not save. Please try again.": "Haikuweza kuhifadhi. Tafadhali jaribu tena.",
    "Site Identifier*": "Utambulisho wa Eneo*",
    "Acacia Valley 01": "Bonde la Mgunga 01",
    "Placement": "Aina ya Mpangilio",
    "Select type": "Chagua aina",
    "Permanent Site": "Eneo la Kudumu",
    "Migratory Site": "Eneo la Kuhamahama",
    "Breeding Site": "Eneo la Uzalishaji wa Malkia",
    "Isolation Site": "Eneo la Karantini",
    "Unit Capacity": "Uwezo wa Mizinga",
    "Area (AC)": "Ukubwa wa Eneo (Ekari)",
    "Flora": "Mimea ya Malisho",
    "Deployment Pivot": "Kituo cha Kuweka Mizinga",
    "Drag to exact hive site": "Buruta hadi eneo halisi la mizinga",
    "Search exact location...": "Tafuta eneo halisi...",
    "SEARCH": "TAFUTA",
    "Latitude": "Latitudo",
    "Longitude": "Longitudo",
    "Operational Notes": "Maelezo ya Uendeshaji",
    "Add important notes for this site...": "Ongeza maelezo muhimu kuhusu eneo hili...",
    "Discard_Draft": "Futa Rasimu",
    "UPDATE_DEPLOYMENT": "SASISHA ENEO LA SHAMBA",
    "INITIALIZE_DEPLOYMENT": "SAJILI ENEO LA SHAMBA",

    // =========================================================================
    // 3. WEATHER TOOL & APIARY WEATHER APP (WeatherToolView, ApiaryWeatherApp, WeatherTelemetryPanel)
    // =========================================================================
    "Weather & Agriculture forecast updated": "Utabiri wa hali ya hewa na kilimo umesasishwa",
    "Failed to refresh weather": "Imeshindwa kusasisha hali ya hewa",
    "Geolocation is not supported by your browser.": "Kivinjari chako hakitumii huduma ya GPS.",
    "Open-Meteo Live Weather & Agronomy": "Hali ya Hewa ya Moja kwa Moja na Kilimo (Open-Meteo)",
    "Live Apiary": "Shamba la Nyuki —",
    "Weather": "Hali ya Hewa",
    "Live Apiary Weather": "Hali ya Hewa ya Moja kwa Moja ya Shamba la Nyuki",
    "7-day forecast, 24-hour temperature curve, wind gusts & 80m flow, humidity & VPD, sea-level/surface pressure, soil moisture, AQI, and spray-safety windows.":
      "Utabiri wa siku 7, mchoro wa halijoto wa saa 24, upepo mkali wa ghafla na mtiririko wa mita 80, unyevunyevu na VPD, shinikizo la angahewa, unyevu wa udongo, ubora wa hewa (AQI), na dirisha salama la unyunyiziaji dawa.",
    "Select apiary": "Chagua shamba la nyuki",
    "Weather data": "Takwimu za hali ya hewa",
    "Unable to fetch live weather": "Imeshindwa kupata hali ya hewa ya moja kwa moja",
    "N/A": "Haipatikani",
    "Weak": "Dhaifu",
    "Moderate": "Wastani",
    "High": "Juu",
    "Very High": "Juu Sana",
    "Extreme": "Kali Kupita Kiasi",
    "Low": "Chini",
    "Good": "Nzuri",
    "Fair": "Wastani",
    "Poor": "Mbaya",
    "Very Poor": "Mbaya Sana",
    "Could not load weather for location": "Haikuweza kupakia hali ya hewa ya eneo hili",
    "Could not find location": "Haikuweza kupata eneo hilo",
    "Could not refresh weather": "Haikuweza kusasisha hali ya hewa",
    "Apiary Weather": "Hali ya Hewa ya Shamba la Nyuki",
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
    "Mainly clear": "Anga safi kwa kiasi kikubwa",
    "Partly cloudy": "Mawingu kiasi",
    "Overcast": "Mawingu mengi",
    "Fog": "Ukungu",
    "Light drizzle": "Manyunyu mepesi",
    "Rain": "Mvua",
    "Rain showers": "Mvua za rasha",
    "Thunderstorm": "Mvua ya radi na ngurumo",
    "Awaiting Data": "Inasubiri Takwimu",
    "Optimal Bee Flight": "Hali Bora ya Kuruka kwa Nyuki",
    "Restricted Flight": "Kuruka kwa Nyuki Kumezuiliwa",
    "Moderate Flight": "Hali ya Wastani ya Kuruka",
    "Return to apiary weather": "Rudi kwenye hali ya hewa ya shamba",
    "Apiary": "Shamba la Nyuki",
    "Open-Meteo Live Telemetry": "Takwimu za Moja kwa Moja za Open-Meteo",
    "Sync live GPS location": "Sawazisha eneo la GPS moja kwa moja",
    "Locating...": "Inatafuta eneo...",
    "Sync GPS": "Sawazisha GPS",
    "Search any city, town, or coordinates worldwide": "Tafuta jiji, mji, au majira ya GPS popote duniani",
    "Locations": "Maeneo",
    "Refresh weather": "Sasisha hali ya hewa",
    "My Apiary": "Shamba Langu la Nyuki",
    "Add location": "Ongeza eneo",
    "Search any city, town, or lat,lon worldwide (e.g. Nairobi, Meru, Arusha, London)...":
      "Tafuta jiji, mji, au latitudo,longitudo duniani kote (mfano Nairobi, Meru, Arusha)...",
    "Loading...": "Inapakia...",
    "Go": "Nenda",
    "Searching Open-Meteo global locations...": "Inatafuta maeneo ya Open-Meteo duniani...",
    "Quick locations": "Maeneo ya haraka",
    "Retry": "Jaribu tena",
    "Loading live weather...": "Inapakia hali ya hewa ya moja kwa moja...",
    "Weather unavailable": "Hali ya hewa haipatikani",
    "Awaiting live data": "Inasubiri takwimu za moja kwa moja",
    "Agriculture crop profile": "Aina ya zao la kilimo",
    "7-day forecast": "Utabiri wa siku 7",
    "Less details": "Maelezo machache",
    "Full daily data": "Takwimu kamili za kila siku",
    "Forecast": "Utabiri",
    "Rain & Prob": "Mvua na Uwezekano",
    "Wind & Gusts": "Upepo na Mipigo ya Upepo",
    "Sun & UV": "Jua na Miale ya UV",
    "ET₀ · GDD · Solar": "Mvukizo (ET₀) · GDD · Mionzi ya Jua",
    "Collapse 7-day forecast": "Kunja utabiri wa siku 7",
    "Expand full 7-day forecast": "Panua utabiri kamili wa siku 7",
    "24-hour forecast": "Utabiri wa saa 24",
    "24-hour temperature curve": "Mchoro wa halijoto wa saa 24",
    "Sync coordinates to load the 24-hour temperature curve.":
      "Sawazisha majira ya GPS ili kupakia mchoro wa halijoto wa saa 24.",
    "Humidity": "Unyevunyevu",
    "Real feel": "Hisia Halisi ya Joto",
    "Pressure": "Shinikizo la Angahewa",
    "Full air quality forecast": "Utabiri kamili wa ubora wa hewa",
    "Agriculture & Bee Forage Intelligence": "Taarifa za Kilimo na Malisho ya Nyuki",
    "Spray Window": "Dirisha la Unyunyiziaji Dawa",
    "Growing Degree Days": "Siku za Joto la Ukuaji (GDD)",
    "ET₀ & Water Balance": "Mvukizo (ET₀) na Uwiano wa Maji",
    "Fungal / Leaf Wet": "Kuvu / Unyevu wa Majani",
    "Atmospheric, Wind & Soil Microclimate": "Hali ya Angahewa, Upepo na Udongo",
    "Dew Point & VPD": "Kiwango cha Umande na VPD",
    "Nectar moisture balance": "Uwiano wa unyevu wa mbochi",
    "Humid air (slow drying)": "Hewa yenye unyevu mwingi (ukaukaji wa polepole)",
    "Ideal nectar & pollen VPD": "Kiwango bora cha VPD kwa mbochi na chavua",
    "Dry air (fast nectar evap)": "Hewa kavu (uvukizaji wa haraka wa mbochi)",
    "Wind Gusts & 80m": "Mipigo ya Upepo na Mita 80",
    "10m gust peak": "Kilele cha upepo wa mita 10",
    "Clouds & Visibility": "Mawingu na Uoni",
    "Sky cover": "Funiko la mawingu angani",
    "Soil (0–18 cm)": "Udongo (sm 0–18)",
    "Root-zone bloom feed": "Lishe ya mizizi kwa kuchanua kwa maua",
    "Forecasts, hourly and daily conditions, air quality and place search come from":
      "Utabiri, hali ya saa na ya kila siku, ubora wa hewa na utafutaji wa maeneo vinatoka",
    ", which aggregates data from national weather services including NOAA, DWD, Meteo-France and ECMWF.":
      ", ambacho kinakusanya takwimu kutoka huduma za kitaifa za hali ya hewa zikiwemo NOAA, DWD, Meteo-France na ECMWF.",
    "Check": "Kagua",

    // =========================================================================
    // 4. DAILY POLLINATION WEATHER BANNER (DailyPollinationWeatherBanner.tsx)
    // =========================================================================
    "Optimal": "Bora Sana",
    "Restricted": "Imezuiwa",
    "Daily Pollination Weather": "Hali ya Hewa ya Uchavushaji ya Kila Siku",
    "Weather-Modeled Flight": "Kuruka Kunakokadiriwa kwa Hali ya Hewa",
    "In-Hive Sensors: Not Connected": "Vihisi Ndani ya Mzinga: Havijaunganishwa",
    "Live daily telemetry from MET Norway (Yr.no) & Open-Meteo. Sensor-only metrics remain unpopulated until hardware is paired.":
      "Takwimu za moja kwa moja za kila siku kutoka MET Norway (Yr.no) na Open-Meteo. Vipimo vya vihisi pekee hubaki wazi hadi vifaa viunganishwe.",
    "Flight Window Today": "Dirisha la Kuruka Leo",
    "Awaiting hourly forecast": "Inasubiri utabiri wa kila saa",
    "Thermal & Bloom Pace": "Kasi ya Joto na Kuchanua kwa Maua",
    "Nectar & Soil Moisture": "Mbochi na Unyevu wa Udongo",
    "Soil --": "Udongo --",
    "Rain & Wind Risk": "Hatari ya Mvua na Upepo",
    "Rain --": "Mvua --",
    "7-Day Pollination Flight-Readiness Strip": "Muhtasari wa Siku 7 wa Utayari wa Nyuki Kuruka",
    "Tap any day for full metrics": "Gusa siku yoyote kwa vipimo kamili",
    "Attributed daily via Apiary GPS · Satellite NDVI per PRD-08 (upcoming) · In-hive sensors N/A":
      "Inatolewa kila siku kupitia GPS ya shamba · NDVI ya satelaiti (inakuja) · Vihisi ndani ya mzinga havipo",
    "No sensor": "Hakuna kihisi",

    // =========================================================================
    // 5. SITE MICROCLIMATE & TOPOGRAPHY BANNER (SiteMicroclimateTopographyBanner.tsx)
    // =========================================================================
    "Site Coordinates": "Majira ya Eneo",
    "Synced GPS Site": "Eneo la GPS Lililosawazishwa",
    "Kibwezi Baseline": "Kipimo Msingi cha Kibwezi",
    "Primary Apiary": "Shamba Kuu la Nyuki",
    "Geolocation not supported by your browser": "Kivinjari chako hakitumii huduma ya GPS",
    "Locking live GPS & Copernicus 90m elevation...":
      "Inachukua GPS ya moja kwa moja na mwinuko wa Copernicus 90m...",
    "Live Device GPS": "GPS ya Moja kwa Moja ya Kifaa",
    "Could not acquire GPS": "Imeshindwa kupata mawimbi ya GPS",
    "Applied live site Temp, RH, Wind & Topography to model":
      "Halijoto, unyevunyevu, upepo na mandhari halisi ya eneo vimetumika kwenye modeli",
    "Apply Live Weather to Model": "Tumia Hali ya Hewa Halisi Kwenye Modeli",
    "Refresh site topography & weather": "Sasisha mandhari na hali ya hewa ya eneo",
    "Elevation": "Mwinuko",
    "Slope / Aspect": "Mteremko / Mwelekeo",
    "Temp (Min–Max)": "Halijoto (Chini–Juu)",
    "RH & VPD": "Unyevunyevu na VPD",
    "High evaporation": "Mvukizo mkubwa",
    "Healthy nectar moisture": "Unyevu mzuri wa mbochi",
    "Wind / Gusts": "Upepo / Mipigo ya Upepo",
    "Site Factor": "Kigezo cha Eneo",
    "Action:": "Hatua:",
    "Zero microclimate or topographic anomalies detected · Recommended entrance orientation:":
      "Hakuna hitilafu za hali ya hewa ndogo au mandhari zilizogunduliwa · Mwelekeo unaopendekezwa wa mlango wa mzinga:",

    // =========================================================================
    // 6. BEEYIELD HIVES VIEW (BeeYieldHivesView.tsx)
    // =========================================================================
    "Offline Baseline": "Kipimo Msingi Nje ya Mtandao",
    "← Back to Hives List": "← Rudi Kwenye Orodha ya Mizinga",
    "Detailed hive health, data history, and inspection records.":
      "Afya ya kina ya mzinga, historia ya takwimu, na kumbukumbu za ukaguzi.",
    "Go to Inspections": "Nenda Kwenye Ukaguzi",
    "Close": "Funga",
    "Active": "Hai",
    "Watch": "Uangalizi",
    "Maintenance": "Matengenezo",
    "Top-Bar Hive": "Mzinga wa Pau za Juu (KTBH)",
    "Flow Hive": "Mzinga wa Flow",
    "Warré Hive": "Mzinga wa Warré",
    "Commercial Deep 12": "Mzinga wa Kibiashara wa Masega 12",
    "Dadant": "Mzinga wa Dadant",
    "African Honey Bee (Apis mellifera scutellata)": "Nyuki wa Kiafrika (Apis mellifera scutellata)",
    "Carniolan (Apis mellifera carnica)": "Nyuki wa Carniolan (Apis mellifera carnica)",
    "Italian (Apis mellifera ligustica)": "Nyuki wa Kiitaliano (Apis mellifera ligustica)",
    "Buckfast Hybrid": "Chotara wa Buckfast",
    "Caucasian (Apis mellifera caucasia)": "Nyuki wa Caucasian (Apis mellifera caucasia)",
    "Stingless Bee (Meliponula bocandei)": "Nyuki Wasio na Mwiba (Meliponula bocandei)",
    "Seasoned Timber / Pine": "Mbao Kavu / Msonobari",
    "Cedar Hardwood": "Mbao Ngumu ya Mwerezi",
    "Cypress Wood": "Mbao ya Msaipresi",
    "Polyurethane Insulated": "Poliyuretheni Yenye Kihami Joto",
    "Langstroth Composite": "Mchanganyiko wa Langstroth",
    "Routine Colony Inspection": "Ukaguzi wa Kawaida wa Kundi la Nyuki",
    "Physical inspection of queen presence, brood pattern, and varroa mites.":
      "Ukaguzi wa ana kwa ana wa uwepo wa malkia, mpangilio wa kizazi, na kupe wa Varroa.",
    "Offline diagnostic assessment loaded": "Tathmini ya uchunguzi nje ya mtandao imepakiwa",
    "Please enter a hive code / identifier": "Tafadhali weka msimbo au utambulisho wa mzinga",
    "Updating hive record...": "Inasasisha kumbukumbu ya mzinga...",
    "Registering hive colony...": "Inasajili kundi la nyuki la mzinga...",
    "Hive colony updated successfully": "Kundi la nyuki la mzinga limesasishwa kikamilifu",
    "New hive colony registered": "Kundi jipya la nyuki limesajiliwa",
    "Failed to save hive colony": "Imeshindwa kuhifadhi kundi la nyuki",
    "Failed to delete hive": "Imeshindwa kufuta mzinga",
    "Saving observations...": "Inahifadhi uchunguzi...",
    "Notes saved successfully": "Maelezo yamehifadhiwa kikamilifu",
    "Could not save notes. Please try again.": "Haikuweza kuhifadhi maelezo. Tafadhali jaribu tena.",
    "Standard hive health check: queen presence, brood pattern, pest detection.":
      "Ukaguzi wa kawaida wa afya ya mzinga: uwepo wa malkia, mpangilio wa kizazi, na ugunduzi wa wadudu.",
    "Scheduling diagnostic task...": "Inapanga kazi ya uchunguzi...",
    "Colony inspection scheduled": "Ukaguzi wa kundi la nyuki umepangwa",
    "Failed to schedule inspection": "Imeshindwa kupanga ukaguzi",
    "Generating spreadsheet...": "Inatengeneza jedwali la CSV...",
    "Hives exported successfully as CSV": "Mizinga imepakuliwa kikamilifu kama CSV",
    "Export failed. Please try again.": "Upakuaji umeshindwa. Tafadhali jaribu tena.",
    "Hives &": "Mizinga na",
    "Colonies Directory": "Orodha ya Makundi ya Nyuki",
    "Hives & Colonies Directory": "Orodha ya Mizinga na Makundi ya Nyuki",
    "Colony health grading, frame architecture, IoT data and apiary bindings":
      "Upimaji wa afya ya kundi la nyuki, muundo wa masega, takwimu za IoT na uhusiano na mashamba",
    "Refresh Hives": "Sasisha Mizinga",
    "Export Hives to Excel": "Pakua Mizinga kama Excel",
    "Register Colony / Add Hive": "Sajili Kundi / Ongeza Mzinga",
    "Add Hive": "Ongeza Mzinga",
    "Register Hive Colony & Architecture": "Sajili Kundi la Nyuki na Muundo wa Mzinga",
    "Configure 8 – 12 frame architecture, queen genetics, apiary site placement, and pair data hardware.":
      "Sanidi muundo wa masega 8 – 12, nasaba ya malkia, eneo la shamba la nyuki, na unganisha vihisi vya takwimu.",
    "Add Hive Colony": "Ongeza Kundi la Mzinga",
    "Total hives": "Jumla ya Mizinga",
    "Active colonies": "Makundi Hai",
    "Needs attention": "Inahitaji Uangalizi",
    "Monitored hardware": "Vifaa Vinavyofuatiliwa",
    "Hive Setup (8 – 12 Frames):": "Mpangilio wa Mzinga (Masega 8 – 12):",
    "Filtered by frame architecture & apiary": "Imechuja kwa muundo wa masega na shamba",
    "8 Frames (Top Bar / L-8)": "Masega 8 (Pau za Juu / L-8)",
    "10 Frames (Langstroth 10)": "Masega 10 (Langstroth 10)",
    "12 Frames (Commercial Deep)": "Masega 12 (Kibiashara Kina Kirefu)",
    "All Apiary Sites": "Mashamba Yote ya Nyuki",
    "Edit Hive Colony": "Hariri Kundi la Mzinga",
    "Register Hive Colony": "Sajili Kundi la Mzinga",
    "Configure colony architecture, frame count & IoT data":
      "Sanidi muundo wa kundi, idadi ya masega na takwimu za IoT",
    "Close form": "Funga fomu",
    "Colony Assignment & Identity": "Utambulisho na Mpangilio wa Kundi",
    "Binding colony to physical apiary site": "Kuunganisha kundi na shamba halisi la nyuki",
    "Hive Code / Tag Identifier": "Msimbo wa Mzinga / Alama",
    "e.g. HIVE-01, BEE-08": "mfano HIVE-01, BEE-08",
    "Apiary Site Location": "Eneo la Shamba la Nyuki",
    "No Apiary Registered": "Hakuna Shamba Lililosajiliwa",
    "Colony Health Grade": "Daraja la Afya ya Kundi",
    "Hive Frame Configuration (8 – 12 Frame Architecture)":
      "Mpangilio wa Masega ya Mzinga (Masega 8 – 12)",
    "Total Frame Capacity": "Jumla ya Uwezo wa Masega",
    "8 Frames (Top Bar / 8-Frame Langstroth)": "Masega 8 (Pau za Juu / Langstroth 8)",
    "10 Frames (Standard Langstroth 10)": "Masega 10 (Langstroth 10 ya Kawaida)",
    "12 Frames (Commercial Deep 12)": "Masega 12 (Kibiashara Kina Kirefu 12)",
    "Brood Chamber Frames": "Masega ya Chumba cha Kizazi",
    "Honey Super Frames": "Masega ya Sanduku la Asali",
    "Construction & Bee Subspecies": "Muundo wa Mzinga na Aina ya Nyuki",
    "Hive Construction Type": "Aina ya Muundo wa Mzinga",
    "Bee Subspecies": "Aina ya Nyuki",
    "Hive Material": "Nyenzo ya Mzinga",
    "Installation Date": "Tarehe ya Kufunga Mzinga",
    "Pair IoT device (Real-time Brood Temp, Humidity & Scale Weight)":
      "Unganisha kifaa cha IoT (Halijoto ya Kizazi, Unyevunyevu na Uzito wa Mizani)",
    "Sensor Brood Temp (°C)": "Halijoto ya Kizazi ya Kihisi (°C)",
    "Sensor Humidity (% RH)": "Unyevunyevu wa Kihisi (% RH)",
    "Sensor Hive Weight (kg)": "Uzito wa Mzinga wa Kihisi (kg)",
    "Beekeeper Field Notes": "Maelezo ya Mfugaji Shambani",
    "Observations on brood density, honey storage, queen genetics, or placement coordinates...":
      "Uchunguzi kuhusu wingi wa kizazi, akiba ya asali, nasaba ya malkia, au majira ya eneo...",
    "AI Colony Health Auditor": "Mkaguzi wa AI wa Afya ya Kundi",
    "Run clinical diagnosis": "Fanya uchunguzi wa kina",
    "Cancel": "Ghairi",
    "Update Colony Record": "Sasisha Kumbukumbu ya Kundi",
    "Save Colony Record": "Hifadhi Kumbukumbu ya Kundi",
    "Search by hive code, apiary, colony status or frame architecture...":
      "Tafuta kwa msimbo wa mzinga, shamba, hali ya kundi au muundo wa masega...",
    "Loading hives & colonies...": "Inapakia mizinga na makundi ya nyuki...",
    "No Hives or Colonies Registered Yet": "Hakuna Mizinga au Makundi Yaliyosajiliwa Bado",
    "No Hives Match Your Filter": "Hakuna Mizinga Inayolingana na Kichujio Chako",
    "Register your first hive colony to bind IoT sensors, track brood chambers, honey supers, and queen performance.":
      "Sajili kundi lako la kwanza la mzinga ili kuunganisha vihisi vya IoT, kufuatilia vyumba vya kizazi, masanduku ya asali, na utendaji wa malkia.",
    "Try clearing your search query or selecting 'All Frame Sizes' / 'All Apiary Sites' above.":
      "Jaribu kufuta utafutaji wako au kuchagua 'Ukubwa Wote wa Masega' / 'Mashamba Yote ya Nyuki' hapo juu.",
    "Add First Colony": "Ongeza Kundi la Kwanza",
    "Registered Apiary": "Shamba Lililosajiliwa",
    "ACTIVE": "HAI",
    "STANDBY (NO COLONY)": "INASUBIRI (HAKUNA KUNDI)",
    "Outside": "Nje",
    "Active colony": "Kundi hai",
    "Standby stand (Awaiting swarm)": "Mzinga wazi (Unasubiri kundi)",
    "Schedule Inspection": "Panga Ukaguzi",
    "Inspect": "Kagua",
    "Notes": "Maelezo",
    "FrameSense AI Comb Analysis": "Uchambuzi wa Sega wa FrameSense AI",
    "Mites Flagged": "Kupe Wamegunduliwa",
    "Irregularity": "Dosari Imegunduliwa",
    "Syrup Nutrition Calculator": "Kikokotoo cha Lishe ya Sharubati",
    "Syrup": "Sharubati",
    "Edit": "Hariri",
    "Hide": "Ficha",
    "Details": "Maelezo",
    "Active Sync Status: Fully Synced": "Hali ya Usawazishaji: Imesawazishwa Kikamilifu",
    "BLE Sync": "Sawazisha BLE",
    "Cloud Sync": "Sawazisha Wingu",
    "Battery Level": "Kiwango cha Betri",
    "Mobile app: 42%": "Programu ya simu: 42%",
    "Signal Strength": "Nguvu ya Mawimbi",
    "Optimal BLE Range": "Masafa Bora ya BLE",
    "Hardware / Firmware": "Kifaa / Programu-dhibiti",
    "Last Report": "Ripoti ya Mwisho",
    "Frame Architecture:": "Muundo wa Masega:",
    "(Langstroth 10 standard)": "(Kiwango cha Langstroth 10)",
    "Hive Type:": "Aina ya Mzinga:",
    "Bee Genetics:": "Nasaba ya Nyuki:",
    "African Honey Bee": "Nyuki wa Kiafrika",
    "None (Standby Stand)": "Hakuna (Mzinga Wazi)",
    "Material:": "Nyenzo:",
    "Seasoned Timber / Wood": "Mbao Kavu / Mti",
    "Outside Hive Temp:": "Halijoto Nje ya Mzinga:",
    "(Weather API)": "(API ya Hali ya Hewa)",
    "Hardware:": "Vifaa:",
    "IoT Active": "IoT Inafanya Kazi",
    "No Sensors (Physical Ledger)": "Hakuna Vihisi (Daftari la Mkono)",
    "Inspection Mode:": "Njia ya Ukaguzi:",
    "Physical Ledger": "Daftari la Mkono",
    "Colony Occupancy:": "Ukazi wa Kundi:",
    "Active Producing Colony (Colonized Langstroth Stand)":
      "Kundi Hai Linalozalisha (Mzinga wa Langstroth Wenye Nyuki)",
    "Standby Stand (Awaiting Swarm Colonization)":
      "Mzinga Wazi (Unasubiri Kundi la Nyuki Kuingia)",
    "Harvest extraction:": "Uvunaji wa asali:",
    "No harvests recorded yet": "Hakuna mavuno yaliyorekodiwa bado",
    "0 kg (Standby Box — No colony colonized yet)":
      "0 kg (Sanduku Wazi — Hakuna kundi lililoingia bado)",
    "Apiarist Notes:": "Maelezo ya Mfugaji:",
    "Download PDF report": "Pakua ripoti ya PDF",
    "Deep placement card": "Kadi ya maelezo ya kina",
    "FrameSense AI Scan": "Uchambuzi wa FrameSense AI",
    "Syrup Nutrition": "Lishe ya Sharubati",
    "Edit colony": "Hariri kundi",
    "Delete record": "Futa kumbukumbu",
    "IoT Data Hardware Registry": "Orodha ya Vifaa vya Takwimu vya IoT",
    "Cross-Device Real-time Sync Active (Phone · Laptop · Tablet)":
      "Usawazishaji wa Moja kwa Moja Uko Hai (Simu · Kompyuta · Kishikwambi)",
    "0 sensors connected · Cloud database and all screens synchronized":
      "Vihisi 0 vimeunganishwa · Hifadhidata ya wingu na vifaa vyote vimesawazishwa",
    "+ Pair Data Device": "+ Unganisha Kifaa cha Takwimu",
    "Remove All Sensors": "Ondoa Vihisi Vyote",
    "All connected sensors have been completely removed across phone, laptop, and tablet.":
      "Vihisi vyote vilivyounganishwa vimeondolewa kabisa kwenye simu, kompyuta, na kishikwambi.",
    "Device Code": "Msimbo wa Kifaa",
    "Bound Colony": "Kundi Lililounganishwa",
    "Status": "Hali",
    "Battery": "Betri",
    "Heartbeat": "Mawasiliano ya Mwisho",
    "No IoT sensor hardware devices detected": "Hakuna vifaa vya vihisi vya IoT vilivyogunduliwa",
    "All fake and mock data connections have been cleared. Pair a genuine In-Hive or Apiary sensor in the Measurement Tools to stream live data.":
      "Miunganisho yote ya majaribio imeondolewa. Unganisha kihisi halisi cha mzinga au shamba katika Zana za Vipimo ili kupokea takwimu za moja kwa moja.",
    "Pair Device in Measurement Tools": "Unganisha Kifaa Kwenye Zana za Vipimo",
    "Unpaired": "Haijaunganishwa",
    "Streaming": "Inatuma Takwimu",
    "Offline": "Nje ya Mtandao",
    "Schedule": "Panga",
    "Inspection": "Ukaguzi",
    "Set a reminder to check on this colony.": "Weka ukumbusho wa kukagua kundi hili la nyuki.",
    "Inspection Title": "Kichwa cha Ukaguzi",
    "Due Date": "Tarehe ya Mwisho",
    "Diagnostic Scope / Notes": "Wigo wa Uchunguzi / Maelezo",
    "Save Task": "Hifadhi Kazi",
    "Notes & Observations": "Maelezo na Uchunguzi",
    "Write observations about queen presence, nectar flow, brood frames, or supers...":
      "Andika uchunguzi kuhusu uwepo wa malkia, mtiririko wa mbochi, masega ya kizazi, au masanduku ya asali...",
    "Save Notes": "Hifadhi Maelezo",

    // =========================================================================
    // 7. HIVES TABLE (HivesTable.tsx)
    // =========================================================================
    "Registry ID": "Namba ya Usajili",
    "Firmware v5.2": "Programu-dhibiti v5.2",
    "Health State": "Hali ya Afya",
    "Unknown": "Haijulikani",
    "Biomass": "Uzito wa Kundi",
    "Thermal": "Halijoto",
    "Signal": "Mawimbi",
    "PWR:": "BETRI:",
    "Search fleet registry...": "Tafuta kwenye orodha ya mizinga...",
    "Live Link": "Muunganisho wa Moja kwa Moja",
    "Registry Null": "Hakuna Kumbukumbu",
    "Revise search parameters": "Rekebisha vigezo vya utafutaji",
    "Prev": "Iliyopita",
    "Next": "Inayofuata",

    // =========================================================================
    // 8. HIVE FORM & MODAL (HiveForm.tsx, HiveFormModal.tsx)
    // =========================================================================
    "Please enter a hive ID": "Tafadhali weka kitambulisho cha mzinga",
    "Please select a location": "Tafadhali chagua eneo",
    "Saving hive data...": "Inahifadhi taarifa za mzinga...",
    "Hive updated successfully": "Mzinga umesasishwa kikamilifu",
    "New hive added successfully": "Mzinga mpya umeongezwa kikamilifu",
    "Could not save changes. Please try again.": "Haikuweza kuhifadhi mabadiliko. Tafadhali jaribu tena.",
    "Hive Identifier*": "Utambulisho wa Mzinga*",
    "Hive Acacia 01": "Mzinga Mgunga 01",
    "Location": "Eneo",
    "Select Location": "Chagua Eneo",
    "Hardware Blueprint": "Aina ya Muundo wa Mzinga",
    "Hive type": "Aina ya mzinga",
    "Select Type": "Chagua Aina",
    "Traditional Log": "Mzinga wa Jadi wa Gogo",
    "Warre": "Mzinga wa Warré",
    "Frame Saturation": "Idadi ya Masega",
    "Brood Chamber Frames (Optional)": "Masega ya Chumba cha Kizazi (Hiari)",
    "e.g. 6 (or leave blank if uncounted)": "mfano 6 (au acha wazi ikiwa hujahesabu)",
    "Bee type": "Aina ya nyuki",
    "Select bee type": "Chagua aina ya nyuki",
    "Italian Bee": "Nyuki wa Kiitaliano",
    "Carniolan Bee": "Nyuki wa Carniolan",
    "Buckfast Bee": "Nyuki wa Buckfast",
    "Operational State": "Hali ya Uendeshaji",
    "Operational state": "Hali ya uendeshaji",
    "Select Status": "Chagua Hali",
    "Nominal": "Kawaida (Bora)",
    "Observation": "Chini ya Uangalizi",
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
      "Unganisha mizani ya mzinga ili kugundua na kuthibitisha kupungua kwa uzito wakati wa uvunaji.",
    "Raw Honey": "Asali Mbichi",
    "Harvest drop reset to unconfirmed estimate for testing.":
      "Kupungua kwa uzito kumerudishwa kuwa makadirio yasiyothibitishwa kwa majaribio.",
    "Don't take it yet - the honey is still drying": "Usivune bado — asali bado inakauka",
    "Honey extraction verified & completed for this cycle":
      "Uvunaji wa asali umethibitishwa na kukamilika kwa mzunguko huu",
    "ready for harvest": "tayari kwa mavuno",
    "ripening": "inakomaa",
    "harvest completed": "mavuno yamekamilika",
    "Apisense scale data tracks daily nectar intake (+1.8 kg) and nighttime water evaporation (drying). Ready to extract once weight plateaus and moisture stabilizes <18%.":
      "Takwimu za mizani ya Apisense hufuatilia uingiaji wa mbochi kila siku (+1.8 kg) na uvukizaji wa maji usiku (ukaukaji). Tayari kuvunwa uzito unapotulia na unyevunyevu kushuka chini ya 18%.",
    "Select Harvest Season": "Chagua Msimu wa Mavuno",
    "Live": "Moja kwa Moja",
    "Honey harvested": "Asali iliyovunwa",
    "An estimate from Scale data until you confirm the harvests.":
      "Makadirio kutoka takwimu za mizani hadi utakapothibitisha mavuno.",
    "Confirm Harvest (~12.5 kg Detected)": "Thibitisha Mavuno (~12.5 kg Imegunduliwa)",
    "Scale Drop Confirmed (12.5 kg Verified)": "Kupungua kwa Mizani Kumethibitishwa (12.5 kg)",
    "Reset confirmation for demo": "Rudisha uthibitisho kwa majaribio",
    "Reset": "Weka upya",
    "Harvest ranking": "Mpangilio wa Mavuno",
    "Apiary harvest total:": "Jumla ya mavuno ya shamba:",
    "Confirm Scale Harvest": "Thibitisha Mavuno ya Mizani",
    "Apisense Data Weight Drop": "Kupungua kwa Uzito wa Mizani ya Apisense",
    "Monitored Hive:": "Mzinga Unaofuatiliwa:",
    "Selected Hive": "Mzinga Uliochaguliwa",
    "Detected Scale Drop:": "Kupungua Kulikogunduliwa:",
    "Moisture Content:": "Kiwango cha Unyevunyevu:",
    "16.8% (Grade A Dry)": "16.8% (Daraja A Kavu)",
    "Extraction Date:": "Tarehe ya Uvunaji:",
    "Confirming this event records an authentic harvest batch in your certified ledger and marks the scale estimate as confirmed.":
      "Kuthibitisha tukio hili hurekodi fungu halisi la mavuno katika daftari lako rasmi na kuthibitisha makadirio ya mizani.",
    "Confirm & Seal Batch": "Thibitisha na Funga Fungu",

    // =========================================================================
    // 10. IOT COLONY HEALTH STATUS CARD (IoTColonyHealthStatusCard.tsx)
    // =========================================================================
    "Check IoT Sync": "Kagua Usawazishaji wa IoT",
    "Colony Health": "Afya ya Kundi la Nyuki",
    "Brood Temp": "Halijoto ya Kizazi",
    "In-Hive RH": "Unyevunyevu Ndani ya Mzinga",
    "Pollination Force": "Nguvu ya Uchavushaji",
    "Sync": "Sawazisha",
    "Hives/Acre Force": "Nguvu ya Mizinga/Ekari",
    "Avg Weight": "Wastani wa Uzito",

    // =========================================================================
    // 11. FRAME ACCOUNTING LEDGER CARD (FrameAccountingLedgerCard.tsx)
    // =========================================================================
    "Per-Hive Frame-by-Frame Accounting (Frames Per Acre Model)":
      "Hesabu ya Masega ya Kila Mzinga (Modeli ya Masega kwa Ekari)",
    "No IoT · No Frame Data": "Hakuna IoT · Hakuna Takwimu za Masega",
    "Every frame in every hive (adult bee frames, brood frames driving pollen demand, food stores, and empty frames) is accounted for once IoT hive sensors are connected. Connect an ApiSense or PLIP device to populate live frame-level FPA accounting.":
      "Kila sega katika kila mzinga (masega ya nyuki wakubwa, masega ya kizazi yanayochochea mahitaji ya chavua, akiba ya chakula, na masega matupu) huhesabiwa pindi vihisi vya IoT vinapounganishwa. Unganisha kifaa cha Apisense au PLIP ili kujaza hesabu za FPA moja kwa moja.",
    "Accounted Bee Frames": "Masega ya Nyuki Yaliyohesabiwa",
    "Brood Frames (Pollen)": "Masega ya Kizazi (Chavua)",
    "Effective FPA": "FPA Inayofanya Kazi",
    "Target Total Frames": "Lengo la Jumla ya Masega",
    "Effective Pollinating": "Masega Yanayochavusha",
    "Effective FPA / Target": "FPA Inayofanya Kazi / Lengo",
    "FPA Benefit": "Faida ya FPA",
    "Box Slots": "Nafasi za Sanduku",
    "Bee Frames": "Masega ya Nyuki",
    "Brood Frames": "Masega ya Kizazi",
    "Food": "Chakula",
    "Empty": "Tupu",
    "IoT Health": "Afya ya IoT",
    "Eff. Frames": "Masega Hai",
    "Grade": "Daraja",
    "Grade A": "Daraja A",
    "Grade B": "Daraja B",
    "Grade C": "Daraja C",
    "IoT Synced": "Imesawazishwa na IoT",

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
    "Primary Nectar Flow": "Mtiririko Mkuu wa Mbochi",
    "Active Bloom": "Maua Yanachanua",
    "High Protein Pollen": "Chavua Yenye Protini Nyingi",
    "Perennial Bloom": "Kuchanua Mwaka Mzima",
    "Spring Stimulation Flow": "Mtiririko wa Kuchochea Ukuaji",
    "Early Bloom": "Kuchanua kwa Mapema",
    "Mineral-Rich Nocturnal Flow": "Mtiririko wa Usiku Wenye Madini",
    "Seasonal Bloom": "Kuchanua kwa Msimu",
    "Drought Groundcover Sustenance": "Malisho ya Kustahimili Ukame",
    "Resilient Bloom": "Maua Yanayostahimili Ukame",
    "Medium": "Wastani",
    "Commercial Apiary": "Shamba la Kibiashara la Nyuki",
    "In Land Devices": "Vifaa vya Shambani",
    "Apiary environmental, weather station, soil moisture & perimeter defense":
      "Mazingira ya shamba la nyuki, kituo cha hali ya hewa, unyevu wa udongo na ulinzi wa mpaka",
    "In Hive Devices": "Vifaa Ndani ya Mzinga",
    "Hive weight data scales, brood core temperature & colony acoustics":
      "Mizani ya uzito wa mzinga, halijoto ya kiini cha kizazi na sauti za kundi la nyuki",
    "Disease Devices": "Vifaa vya Kugundua Magonjwa",
    "Early Varroa detection, American Foulbrood scanner & biosecurity traps":
      "Ugunduzi wa mapema wa kupe wa Varroa, kichunguzi cha ugonjwa wa kizazi na mitego ya usalama wa kibiolojia",
    "Weather & Soil": "Hali ya Hewa na Udongo",
    "Scales & Vitals": "Mizani na Vipimo Muhimu",
    "Varroa & Disease": "Kupe wa Varroa na Magonjwa",
    "Scan Sensor Hardware QR Code": "Changanua Msimbo wa QR wa Kihisi",
    "Please enter a valid sensor serial": "Tafadhali weka namba halali ya mfululizo ya kihisi",
    "Cannot pair sensor: hardware serial does not match an In-Hive sensor.":
      "Haiwezi kuunganisha kihisi: namba ya kifaa hailingani na kihisi cha ndani ya mzinga.",
    "Point camera at sensor QR code": "Elekeza kamera kwenye msimbo wa QR wa kihisi",
    "Position hardware barcode or QR label steadily inside frame":
      "Weka msimbo pau au lebo ya QR ya kifaa kwa utulivu ndani ya fremu",
    "Or Enter Hardware Serial / QR Code Manually:": "Au Weka Namba ya Kifaa / Msimbo wa QR kwa Mkono:",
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
    "Pair Weight Scale Load Cell": "Unganisha Mizani ya Uzito ya Mzinga",
    "Pair VitalSensor Hardware": "Unganisha Kifaa cha VitalSensor",
    "Align Scale Barcode / QR Code": "Panga Msimbo Pau / QR wa Mizani",
    "Align VitalSensor QR code": "Panga Msimbo wa QR wa VitalSensor",
    "Point camera at QR code on scale stand or load cell casing":
      "Elekeza kamera kwenye msimbo wa QR ulioko kwenye msingi wa mizani",
    "Point camera at QR code on sensor waterproof casing":
      "Elekeza kamera kwenye msimbo wa QR ulioko kwenye kasha la kihisi",
    "Hardware Device Model": "Muundo wa Kifaa",
    "Scale Serial / Barcode *": "Namba ya Mizani / Msimbo Pau *",
    "VitalSensor Serial / QR Code *": "Namba ya VitalSensor / Msimbo wa QR *",
    "Scan with Camera": "Changanua kwa Kamera",
    "Found on the scale load cell base casing or QR barcode sticker.":
      "Inapatikana kwenye msingi wa mizani au kibandiko cha msimbo wa QR.",
    "Found on the waterproof casing label or QR barcode sticker.":
      "Inapatikana kwenye lebo ya kasha la kihisi au kibandiko cha msimbo wa QR.",
    "✓ Weight Scale Hardware Verified": "✓ Kifaa cha Mizani ya Uzito Kimethibitishwa",
    "✓ In-Hive Hardware Verified": "✓ Kifaa cha Ndani ya Mzinga Kimethibitishwa",
    "⚠ Invalid or Mismatched Serial": "⚠ Namba ya Kifaa Si Halali au Hailingani",
    "Confirm & Pair Scale": "Thibitisha na Unganisha Mizani",
    "Confirm & Pair Sensor": "Thibitisha na Unganisha Kihisi",
    "Connecting to hardware data...": "Inaunganisha na takwimu za kifaa...",
    "No device connected": "Hakuna kifaa kilichounganishwa",
    "Waiting for sensor stream...": "Inasubiri mtiririko wa takwimu za kihisi...",
    "Harvest batch deleted": "Fungu la mavuno limefutwa",
    "Harvest batch updated": "Fungu la mavuno limesasishwa",
    "Beekeeper note saved": "Maelezo ya mfugaji yamehifadhiwa",
    "Back to hive overview": "Rudi kwenye muhtasari wa mzinga",
    "Colony Strength & Brood Frames": "Nguvu ya Kundi na Masega ya Kizazi",
    "Close (Esc)": "Funga (Esc)",
    "Colony strength is calculated by frames of covered brood & adult bee density.":
      "Nguvu ya kundi huhesabiwa kwa idadi ya masega ya kizazi kilichofunikwa na wingi wa nyuki wakubwa.",
    "Edit strength": "Hariri nguvu ya kundi",
    "Edit Frames": "Hariri Masega",
    "No colony strength verification recorded": "Hakuna uthibitisho wa nguvu ya kundi uliorekodiwa",
    "Save": "Hifadhi",
    "Colony Strength History": "Historia ya Nguvu ya Kundi",
    "No historical colony strength records logged yet.":
      "Hakuna kumbukumbu za historia ya nguvu ya kundi zilizorekodiwa bado.",
    "Back to apiaries": "Rudi kwenye mashamba ya nyuki",
    "Apiaries": "Mashamba ya Nyuki",
    "Queenright": "Ina Malkia",
    "VitalSensor Synced": "VitalSensor Imesawazishwa",
    "No Sensor Attached": "Hakuna Kihisi Kilichofungwa",
    "Previous hive": "Mzinga uliopita",
    "Next hive": "Mzinga unaofuata",
    "More options": "Chaguo zaidi",
    "Hive actions": "Vitendo vya mzinga",
    "Edit Hive Info": "Hariri Taarifa za Mzinga",
    "Scan / Pair Sensor": "Changanua / Unganisha Kihisi",
    "Delete Hive": "Futa Mzinga",
    "Close hive details": "Funga maelezo ya mzinga",
    "Hive state": "Hali ya Mzinga",
    "Inspections": "Ukaguzi",
    "Current weight": "Uzito wa sasa",
    "Honey gain": "Ongezeko la asali",
    "Conditions": "Hali ya Mazingira",
    "No scale/environmental station connected to this stand.":
      "Hakuna mizani au kituo cha hali ya hewa kilichounganishwa kwenye mzinga huu.",
    "Outside temperature": "Halijoto ya nje",
    "Inside hive temperature": "Halijoto ndani ya mzinga",
    "No in-hive device connected. Tap '+ Sync Device' below to activate live hourly temperature trend.":
      "Hakuna kifaa ndani ya mzinga kilichounganishwa. Gusa '+ Sawazisha Kifaa' hapa chini ili kuwasha mchoro wa halijoto wa kila saa.",
    "Live Stream": "Mtiririko wa Moja kwa Moja",
    "No in-hive device connected. Tap '+ Sync Device' below to activate live humidity trend.":
      "Hakuna kifaa ndani ya mzinga kilichounganishwa. Gusa '+ Sawazisha Kifaa' hapa chini ili kuwasha mchoro wa unyevunyevu.",
    "No in-hive device connected. Tap '+ Sync Device' below for barometric pressure data.":
      "Hakuna kifaa ndani ya mzinga kilichounganishwa. Gusa '+ Sawazisha Kifaa' hapa chini kwa takwimu za shinikizo la angahewa.",
    "Hardware Sync State": "Hali ya Usawazishaji wa Vifaa",
    "VitalSensor Online": "VitalSensor Iko Mtandaoni",
    "0 Sensors Active": "Vihisi 0 Vinavyofanya Kazi",
    "In-Hive VitalSensor": "VitalSensor Ndani ya Mzinga",
    "No device paired": "Hakuna kifaa kilichounganishwa",
    "Disconnected sensor. Data & Varroa acoustic monitoring inactive.":
      "Kihisi kimetenganishwa. Ufuatiliaji wa takwimu na sauti za Varroa umezimwa.",
    "Unpair": "Tenganisha",
    "Sync Device": "Sawazisha Kifaa",
    "Weight Scale Load Cell": "Mizani ya Uzito ya Mzinga",
    "Scale Stand Connected": "Msingi wa Mizani Umeunganishwa",
    "No scale paired": "Hakuna mizani iliyounganishwa",
    "Unpaired scale stand.": "Msingi wa mizani umetenganishwa.",
    "Sync Scale": "Sawazisha Mizani",
    "Biohazard & Parasite Defense": "Ulinzi Dhidi ya Vimelea na Magonjwa",
    "Varroa Detection & Health": "Ugunduzi wa Kupe wa Varroa na Afya",
    "Device Required": "Kifaa Kinahitajika",
    "Varroa Alert": "Tahadhari ya Kupe wa Varroa",
    "Sensor Monitored": "Inafuatiliwa na Kihisi",
    "Telemetric Varroa Detection Unavailable": "Ugunduzi wa Kihisi wa Varroa Haupatikani",
    "Connect VitalSensor": "Unganisha VitalSensor",
    "Log Physical Inspection": "Rekodi Ukaguzi wa Mkono",
    "Varroa Mite Detection Alert": "Tahadhari ya Kugunduliwa kwa Kupe wa Varroa",
    "High Risk": "Hatari Kubwa",
    "Elevated acoustic agitation signature (260 Hz cluster distress) detected by VitalSensor. High probability of phoretic mite load.":
      "Sauti ya msukosuko wa kundi (260 Hz) imegunduliwa na VitalSensor. Kuna uwezekano mkubwa wa kuwepo kwa kupe wa Varroa.",
    "Opening Inspection & IPM treatment protocol log.":
      "Inafungua daftari la ukaguzi na itifaki ya matibabu ya IPM.",
    "Apply IPM Treatment Protocol": "Tumia Itifaki ya Matibabu ya IPM",
    "Optimal Colony Biosecurity · Varroa Free": "Usalama Bora wa Kibiolojia · Hakuna Kupe wa Varroa",
    "Colony Strength": "Nguvu ya Kundi la Nyuki",
    "View History": "Tazama Historia",
    "Covered brood frames": "Masega ya kizazi kilichofunikwa",
    "Unrecorded": "Haijarekodiwa",
    "Queen Assessment": "Tathmini ya Malkia",
    "Breeding year": "Mwaka wa uzalishaji",
    "Origin": "Asili",
    "Own breeding (Apiary Raised)": "Uzalishaji wa shamba letu",
    "Insemination": "Upandishaji wa Malkia",
    "Natural Drone Congregation": "Upandishaji wa Asili na Nyuki Dume",
    "Beekeeper observation note": "Maelezo ya uchunguzi wa mfugaji",
    "Add observation...": "Ongeza uchunguzi...",
    "+ Add inspection observation note": "+ Ongeza maelezo ya uchunguzi wa ukaguzi",

    // Syrup Tab inside ApiariesPage
    "Calculator": "Kikokotoo",
    "Log Feed": "Rekodi Ulishaji",
    "Persists to Apiary Ledger": "Inahifadhiwa Kwenye Daftari la Shamba",
    "Volume (Litres)": "Ujazo (Lita)",
    "Feed Date": "Tarehe ya Kulisha",
    "Syrup Ratio": "Uwiano wa Sharubati",
    "1:1 (Spring Brood Stimulation)": "1:1 (Kuchochea Kizazi)",
    "3:2 (All-Purpose Dearth Feeding)": "3:2 (Ulishaji wa Kipindi cha Ukame)",
    "2:1 (Autumn / Winter Storage)": "2:1 (Akiba ya Msimu wa Baridi / Ukame Mrefu)",
    "Feeder Apparatus": "Chombo cha Kulishia",
    "Rapid Top Feeder (Hive Cover)": "Kilishi cha Juu cha Haraka (Kifuniko cha Mzinga)",
    "Frame Feeder (In-Hive Division Board)": "Kilishi cha Ndani ya Mzinga (Sega)",
    "Entrance Boardman Feeder": "Kilishi cha Mlangoni (Boardman)",
    "Open Pail / Bucket Feeder": "Kilishi cha Ndoo Wazi",
    "Inspection Observations / Additives": "Uchunguzi / Virutubisho Vilivyoongezwa",
    "e.g., Added HiveAlive thymol extract, bees taking enthusiastically":
      "mfano, Imeongezwa virutubisho vya thymol, nyuki wanakula kwa kasi",
    "Save to Feeding Ledger": "Hifadhi Kwenye Daftari la Ulishaji",
    "Syrup Recipe Calculator": "Kikokotoo cha Mchanganyiko wa Sharubati",
    "Linked hive:": "Mzinga uliounganishwa:",
    "Nutritional Ratio:": "Uwiano wa Lishe:",
    "Spring / Stimulation": "Kuchochea Ukuaji",
    "Medium / All-Purpose": "Wastani / Matumizi Yote",
    "Heavy / Storage Feed": "Nzito / Akiba ya Chakula",
    "Medium — all-purpose maintenance feed for dearth periods and summer.":
      "Wastani — chakula cha matengenezo kwa vipindi vya ukosefu wa maua na kiangazi.",
    "Thin — simulates natural spring nectar flow, stimulates queen laying & wax comb drawing.":
      "Nyepesi — huiga mtiririko wa mbochi wa asili, huchochea malkia kutaga na nyuki kujenga masega ya nta.",
    "Heavy — dense autumn & winter storage feed with minimal moisture bees need to evaporate.":
      "Nzito — chakula kizito cha akiba chenye maji kidogo ili nyuki wasipate shida ya kukikausha.",
    "How much syrup do you want to prepare?": "Unataka kutayarisha kiasi gani cha sharubati?",
    "Enter desired syrup batch volume": "Weka ujazo wa sharubati unaotaka",
    "Litres": "Lita",
    "Presets:": "Viwango vya Haraka:",
    "Pure Water Required": "Maji Safi Yanayohitajika",
    "Boil & remove from heat": "Chemsha kisha epua motoni",
    "Granulated White Sugar": "Sukari Nyeupe ya Chembechembe",
    "Pure white sucrose (100%)": "Sukari nyeupe safi (100%)",
    "How to prepare sugar syrup safely": "Jinsi ya kutayarisha sharubati ya sukari kwa usalama",
    "8 golden rules": "Kanuni 8 muhimu",
    "Use white sugar, pure sucrose.": "Tumia sukari nyeupe safi pekee.",
    "Not brown, not cane molasses, not unrefined. Dark sugars carry ash and indigestible mineral residues — that causes fatal dysentery in bees.":
      "Usitumie sukari ya kahawia, molasi, au isiyosafishwa. Sukari nyeusi ina majivu na madini yasiyomeng'enywa ambayo husababisha kuhara kunakoua nyuki.",
    "Weigh the sugar on a scale, do not measure by volume.": "Pima sukari kwa mizani, usipime kwa ujazo.",
    "A litre of granulated sugar weighs ~0.85 kg, not 1 kg. Measuring with cups causes inconsistent ratios.":
      "Lita moja ya sukari ina uzito wa takriban kilo 0.85, si kilo 1. Kupima kwa vikombe husababisha uwiano usio sahihi.",
    "Boil water first, take pot off heat — then stir in sugar.": "Chemsha maji kwanza, epua motoni — kisha koroga sukari.",
    "Never boil the sugar solution. Prolonged heating hydrolyzes sucrose into toxic Hydroxymethylfurfural (HMF).":
      "Usichemshe mchanganyiko wa sukari. Moto mwingi hubadilisha sukari kuwa kemikali ya sumu ya HMF kwa nyuki.",
    "Add sugar gradually and stir until 100% dissolved.": "Ongeza sukari taratibu na koroga hadi iyeyuke kabisa (100%).",
    "Undissolved crystals sink to the bottom of the feeder and accelerate premature crystallization.":
      "Chembechembe zisizoyeyuka huzama chini ya kilishi na kusababisha sharubati kuganda mapema.",
    "Serve lukewarm or room temperature, never hot.": "Wape nyuki ikiwa vuguvugu au ya halijoto ya kawaida, kamwe si moto.",
    "Hot syrup will burn worker bees and destabilize core nest humidity.":
      "Sharubati ya moto itawaunguza nyuki wafanyakazi na kuharibu unyevunyevu wa ndani ya mzinga.",
    "Prepare only what the colony consumes in 2–4 days.": "Tayarisha kiasi ambacho kundi linamaliza ndani ya siku 2–4.",
    "Fermenting syrup in warm weather breeds yeasts and triggers dysentery.":
      "Sharubati inayochacha katika hali ya joto hukuza hamira na kusababisha ugonjwa wa kuhara kwa nyuki.",
    "Zero spills around the apiary.": "Usimwage sharubati karibu na shamba la nyuki.",
    "The smell of spilled sugar water during dearth triggers aggressive robbing frenzies.":
      "Harufu ya maji ya sukari yaliyomwagika wakati wa ukame huchochea wizi mkali wa asali kati ya makundi.",
    "Inspect feeder 48 hours post-fill.": "Kagua kilishi saa 48 baada ya kujaza.",
    "Ensure no drowning occurred and verify uptake rate.": "Hakikisha nyuki hawakuzama na thibitisha kasi ya ulaji.",
    "Critical Rule:": "Kanuni Muhimu Sana:",
    "Feeding entry removed": "Rekodi ya ulishaji imeondolewa",
    "Delete entry": "Futa rekodi",
    "Use the recipe calculator above to mix and log nutritional feedings.":
      "Tumia kikokotoo hapo juu kuchanganya na kurekodi ulishaji wa lishe.",
    "Please enter a valid syrup volume": "Tafadhali weka ujazo halali wa sharubati",

    // FrameSense Tab inside ApiariesPage
    "+ New Scan": "+ Uchambuzi Mpya",
    "← Back to List": "← Rudi Kwenye Orodha",
    "AI Comb Diagnostics": "Uchunguzi wa Sega wa AI",
    "AI-based analysis of frame photos — classifies comb cells, detects queen cells, determines coverage and estimates the number of bees, and provides clinical apicultural recommendations.":
      "Uchambuzi wa picha za masega kwa AI — huainisha seli za sega, hugundua seli za malkia, hupima eneo lililojaa, hukadiria idadi ya nyuki, na kutoa ushauri wa kitaalamu wa ufugaji nyuki.",
    "Add frame photos for analysis": "Ongeza picha za masega kwa uchambuzi",
    "The frame should be fully visible in the photo (no cropped corners or edges) and fill almost the entire view, leaving only a small margin.":
      "Sega linapaswa kuonekana lote kwenye picha (bila kukata pembe au kingo) na kujaza karibu eneo lote la picha.",
    "Middle (central) frame": "Sega la kati",
    "Required": "Lazima",
    "Tap to capture or upload central frame": "Gusa kupiga picha au kupakia sega la kati",
    "First frame in the hive": "Sega la kwanza mzingani",
    "Optional": "Hiari",
    "Last frame in the hive": "Sega la mwisho mzingani",
    "Running BeeYield AI Vision Model...": "Inaendesha modeli ya picha ya BeeYield AI...",
    "BeeYield AI analyzing frame cells...": "BeeYield AI inachambua seli za sega...",
    "Send for analysis": "Tuma kwa uchambuzi",
    "Central brood frame photo is required for FrameSense analysis":
      "Picha ya sega la kati la kizazi inahitajika kwa uchambuzi wa FrameSense",
    "Uploading high-resolution comb imagery...": "Inapakia picha za sega zenye ubora wa juu...",
    "Segmenting worker comb & honey rings...": "Inatenganisha seli za kizazi na pete za asali...",
    "Running BeeYield Neural Vision & Queen Cell Detect...":
      "Inaendesha BeeYield Vision na kugundua seli za malkia...",
    "Back to list": "Rudi kwenye orodha",
    "AI Comb Diagnostic Report": "Ripoti ya Uchunguzi wa Sega wa AI",
    "Analysis completed": "Uchambuzi umekamilika",
    "Processing...": "Inachakata...",
    "FrameSense diagnostic certificate prepared for download":
      "Cheti cha uchunguzi wa FrameSense kimeandaliwa kupakuliwa",
    "Download PDF Certificate": "Pakua Cheti cha PDF",
    "Brood Area Coverage": "Eneo la Kizazi",
    "Stores (Honey/Pollen)": "Akiba (Asali/Chavua)",
    "Comb Surface Drawn": "Sega Lililojengwa",
    "Queen Cells Detected": "Seli za Malkia Zilizogunduliwa",
    "Swarm risk: Low": "Hatari ya kuhama: Chini",
    "Est. Worker Population": "Makadirio ya Nyuki Wafanyakazi",
    "Neural hive estimation": "Makadirio ya AI ya mzinga",
    "Comb Architecture & Cell Classification": "Muundo wa Sega na Uainishaji wa Seli",
    "Worker Brood Capped": "Kizazi cha Wafanyakazi Kilichofunikwa",
    "Eggs & Open Larvae": "Mayai na Mabuu Wazi",
    "Honey & Nectar Perimeter": "Mzunguko wa Asali na Mbochi",
    "Pollen Stores": "Akiba ya Chavua",
    "Empty Drawn Cells": "Seli Tupu Zilizojengwa",
    "Drone Comb": "Sega la Nyuki Dume",
    "BeeYield AI Analysis Summary": "Muhtasari wa Uchambuzi wa BeeYield AI",
    "Back to Analysis List": "Rudi Kwenye Orodha ya Uchambuzi",
    "FrameSense analysis record removed": "Rekodi ya uchambuzi wa FrameSense imeondolewa",
    "Brood": "Kizazi",
    "Stores": "Akiba",
    "Comb surface": "Uso wa sega",
    "Queen cells": "Seli za malkia",
    "Bees": "Nyuki",
    "No FrameSense photo analyses for this hive yet":
      "Hakuna uchambuzi wa picha wa FrameSense kwa mzinga huu bado",
    'Tap "+ New Scan" above to photograph frames and run BeeYield AI comb vision.':
      'Gusa "+ Uchambuzi Mpya" hapo juu kupiga picha masega na kuendesha uchambuzi wa BeeYield AI.',

    // Notes Tab inside ApiariesPage
    "+ Add Note": "+ Ongeza Maelezo",
    "Hands-free Voice Dictation": "Kuandika kwa Sauti Bila Mikono",
    "Listening...": "Inasikiliza...",
    "Voice Dictate": "Amuru kwa Sauti",
    "Voice dictation is not supported by your current browser.":
      "Kuandika kwa sauti hakutumiki kwenye kivinjari chako cha sasa.",
    "Listening... Speak your observation notes.": "Inasikiliza... Sema maelezo yako ya uchunguzi.",
    "Please enter observation text before requesting BeeGPT insights":
      "Tafadhali andika uchunguzi kwanza kabla ya kuomba ushauri wa BeeGPT",
    "Please enter observation content": "Tafadhali weka maudhui ya uchunguzi",
    "Observation note saved to hive history": "Maelezo ya uchunguzi yamehifadhiwa kwenye historia ya mzinga",
    "Category": "Kategoria",
    "General Observation": "Uchunguzi wa Jumla",
    "Disease / Varroa Audit": "Ukaguzi wa Magonjwa / Kupe wa Varroa",
    "Feeding & Nutrition": "Ulishaji na Lishe",
    "Honey Flow & Supering": "Mtiririko wa Asali na Kuongeza Masanduku",
    "Flora Blooming & Forage": "Kuchanua kwa Maua na Malisho",
    "Observation Notes": "Maelezo ya Uchunguzi",
    "Dictate or type observations: brood pattern, queen demeanor, comb drawing, pollen intake, or varroa mite drop...":
      "Sema au andika uchunguzi: mpangilio wa kizazi, tabia ya malkia, ujenzi wa sega, uingiaji wa chavua, au kupe wa Varroa...",
    "Quick Tags:": "Lebo za Haraka:",
    "Consulting BeeGPT Apicultural AI...": "Inawasiliana na BeeGPT AI ya Ufugaji Nyuki...",
    "Run BeeGPT Clinical Diagnosis": "Fanya Uchunguzi wa Kitaalamu wa BeeGPT",
    "BeeGPT Advisory:": "Ushauri wa BeeGPT:",
    "Save Observation Note": "Hifadhi Maelezo ya Uchunguzi",
    "Search notes by keyword, tag, or observation...":
      "Tafuta maelezo kwa neno kuu, lebo, au uchunguzi...",
    "All Categories": "Kategoria Zote",
    "Disease / Varroa": "Magonjwa / Kupe wa Varroa",
    "Feeding / Diet": "Ulishaji / Lishe",
    "Honey Flow": "Mtiririko wa Asali",
    "Weather / Flora": "Hali ya Hewa / Mimea",
    "Delete note": "Futa maelezo",
    "Note removed": "Maelezo yameondolewa",
    "BeeGPT Assessment:": "Tathmini ya BeeGPT:",
    'Tap "+ Add Note" to record observations with hands-free voice dictation.':
      'Gusa "+ Ongeza Maelezo" kurekodi uchunguzi kwa kutumia sauti.',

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
      "Malkia ameonekana, mpangilio mzuri wa kizazi, akiba ya chavua imejaa...",
    "Save Physical Inspection": "Hifadhi Ukaguzi wa Mkono",
    "Sighted Active": "Ameonekana Hai",
    "Not Sighted": "Hajaonekana",
    "Regular Cycle": "Mzunguko wa Kawaida",
    "Honey Harvest Batches": "Mafungu ya Mavuno ya Asali",
    "+ Add Harvest": "+ Ongeza Mavuno",
    "Batch Code": "Msimbo wa Fungu",
    "Quantity (kg)": "Kiasi (kg)",
    "Save Batch Log": "Hifadhi Kumbukumbu ya Fungu",
    "Download Certificate": "Pakua Cheti",
    "No harvests logged yet.": "Hakuna mavuno yaliyorekodiwa bado.",
    "Sensor Pairing": "Uunganishaji wa Kihisi",
    "VitalSensor Active": "VitalSensor Inafanya Kazi",
    "Paired VitalSensor Hardware": "Kifaa cha VitalSensor Kilichounganishwa",
    "Change": "Badilisha",
    "+ Pair VitalSensor Hardware": "+ Unganisha Kifaa cha VitalSensor",

    // Add Device & Edit Hive / Batch / Harvest Modals
    "Please enter or scan a device code / serial": "Tafadhali weka au changanua msimbo wa kifaa",
    "1. Choose Device Category *": "1. Chagua Kategoria ya Kifaa *",
    "Select deployment context": "Chagua mazingira ya matumizi",
    "2. Device Model / Hardware Type *": "2. Muundo / Aina ya Kifaa *",
    "Assign To Hive": "Panga Kwenye Mzinga",
    "Target Colony": "Kundi Lengwa",
    "-- Unassigned (Station Standby) --": "-- Haijapangwa (Kituo cha Akiba) --",
    "3. Scan QR Tag or Enter Hardware Code *": "3. Changanua QR au Weka Msimbo wa Kifaa *",
    "Scan Sensor (Camera)": "Changanua Kihisi (Kamera)",
    "Scan barcode/QR on the enclosure or enter code manually for weight scales, IoT devices, and pathogen traps.":
      "Changanua msimbo pau/QR kwenye kasha au andika msimbo kwa mkono kwa mizani, vifaa vya IoT, na mitego ya wadudu.",
    "Scan": "Changanua",
    "Register Device": "Sajili Kifaa",
    "Please enter a hive code": "Tafadhali weka msimbo wa mzinga",
    "Hive Code": "Msimbo wa Mzinga",
    "Hive Architecture": "Muundo wa Mzinga",
    "Langstroth 10-Frame": "Langstroth ya Masega 10",
    "Top Bar Hive (KTBH)": "Mzinga wa Pau za Juu (KTBH)",
    "Dadant 12-Frame": "Dadant ya Masega 12",
    "Warre Hive": "Mzinga wa Warré",
    "Brood Chamber Frames (Owner Count)": "Masega ya Chumba cha Kizazi (Hesabu ya Mfugaji)",
    "e.g. 6 (or leave blank)": "mfano 6 (au acha wazi)",
    "Honey / Food Frames": "Masega ya Asali / Chakula",
    "e.g. 4 (optional)": "mfano 4 (hiari)",
    "Enter the audited brood frames if known. If you haven't counted or added this yet, leave blank and it will not be shown.":
      "Weka idadi ya masega ya kizazi yaliyokaguliwa ikiwa unajua. Ikiwa bado hujahesabu, acha wazi na haitaonyeshwa.",
    "Queen Status & Breeding Details": "Hali ya Malkia na Maelezo ya Uzalishaji",
    "Queen Present?": "Malkia Yupo?",
    "✓ Queen Present (Queenright)": "✓ Malkia Yupo",
    "✕ Queenless": "✕ Hana Malkia",
    "Breeding Year": "Mwaka wa Uzalishaji",
    "Colony Strength & Operational Availability": "Nguvu ya Kundi na Matumizi ya Uendeshaji",
    "Strong (8–10 Frames)": "Imara (Masega 8–10)",
    "Moderate (5–7 Frames)": "Wastani (Masega 5–7)",
    "Weak / Nucleus (<5 Frames)": "Dhaifu / Kundi Dogo (<Masega 5)",
    "Very Strong (>10 Frames)": "Imara Sana (>Masega 10)",
    "Critical (<3 Frames)": "Hatari (<Masega 3)",
    "Colony Availability": "Matumizi ya Kundi",
    "Dedicated Honey Production": "Uzalishaji Maalum wa Asali",
    "Pollination Contracts": "Mikataba ya Uchavushaji",
    "Queen Rearing & Breeding": "Uleaji na Uzalishaji wa Malkia",
    "Splits & Nucleus Production": "Mgawanyo na Uzalishaji wa Makundi Mapya",
    "Under Quarantine": "Chini ya Karantini",
    "Wintering / Seasonal Rest": "Mapumziko ya Msimu",
    "Pair IoT Device / Sensor (Optional)": "Unganisha Kifaa cha IoT / Kihisi (Hiari)",
    "Select Device Category:": "Chagua Kategoria ya Kifaa:",
    "Device Hardware Type:": "Aina ya Kifaa:",
    "Scan QR or Enter Code (Weight Scales, VitalSensors, etc.):":
      "Changanua QR au Weka Msimbo (Mizani, VitalSensors, n.k.):",
    "Save Changes": "Hifadhi Mabadiliko",
    "Please enter a batch code": "Tafadhali weka msimbo wa fungu",
    "Edit Harvest Batch": "Hariri Fungu la Mavuno",
    "Yield (kg)": "Mavuno (kg)",
    "Harvest Date": "Tarehe ya Mavuno",
    "Botanical Honey Type": "Aina ya Mimea ya Asali",
    "Moisture %": "Unyevunyevu %",
    "Edit Certified Harvest Batch": "Hariri Fungu Rasmi la Mavuno",
    "Honey Type": "Aina ya Asali",
    "Yield Quantity (kg)": "Kiasi cha Mavuno (kg)",
    "Color Grade": "Daraja la Rangi",
    "Quality Standard": "Kiwango cha Ubora",
    "Water White": "Nyeupe Kama Maji",
    "Extra White": "Nyeupe Zaidi",
    "Extra Light Amber": "Kahawia Nyepesi Sana",
    "Light Amber": "Kahawia Nyepesi",
    "Amber": "Kahawia ya Dhahabu",
    "Dark Amber": "Kahawia Nzito",
    "Export Grade A Raw (<18%)": "Daraja A ya Mauzo Nje (<18%)",
    "Standard Grade A Raw (18-20%)": "Daraja A ya Kawaida (18-20%)",
    "Grade B Industrial (>20%)": "Daraja B ya Viwandani (>20%)",

    // Apiary Detail Modal & Main Page
    "Hive code is required": "Msimbo wa mzinga unahitajika",
    "Please enter a valid harvest quantity in kg": "Tafadhali weka kiasi halali cha mavuno kwa kg",
    "Harvest record deleted": "Kumbukumbu ya mavuno imefutwa",
    "Harvest record updated": "Kumbukumbu ya mavuno imesasishwa",
    "Back to Apiary Stations": "Rudi Kwenye Vituo vya Mashamba",
    "Back to Apiaries": "Rudi Kwenye Mashamba",
    "Edit Apiary": "Hariri Shamba",
    "Delete Apiary": "Futa Shamba",
    "Delete this apiary station": "Futa kituo hiki cha shamba la nyuki",
    "Live Weather Synced": "Hali ya Hewa Imesawazishwa",
    "Refresh live weather for this location": "Sasisha hali ya hewa ya moja kwa moja ya eneo hili",
    "Forage & Flora": "Malisho na Mimea",
    "Scheduled Tasks": "Kazi Zilizopangwa",
    "Cards": "Kadi",
    "Table": "Jedwali",
    "Scheduled Apiary Tasks & Inspections": "Kazi na Ukaguzi Uliopangwa wa Shamba",
    "Varroa Mite Treatment Check": "Ukaguzi wa Matibabu ya Kupe wa Varroa",
    "Due Today": "Inahitajika Leo",
    "Super Honey Box Addition": "Kuongeza Sanduku la Juu la Asali",
    "In 2 Days": "Baada ya Siku 2",
    "Standby stands": "Mizinga Wazi",
    "Paired sensors": "Vihisi Vilivyounganishwa",
    "Filtered by frame architecture": "Imechuja kwa muundo wa masega",
    "Apiary Target & Hive Identification": "Shamba Lengwa na Utambulisho wa Mzinga",
    "Hive Code / Tag": "Msimbo wa Mzinga / Alama",
    "Hive Construction Architecture": "Muundo wa Ujenzi wa Mzinga",
    "Langstroth 8-Frame": "Langstroth ya Masega 8",
    "Commercial Deep 12-Frame": "Mzinga wa Kibiashara wa Masega 12",
    "Top Bar Hive (Kenya Top Bar)": "Mzinga wa Pau za Juu (KTBH)",
    "Colony Status": "Hali ya Kundi",
    "Active Producing Colony": "Kundi Hai Linalozalisha",
    "Standby Stand (Awaiting Swarm)": "Mzinga Wazi (Unasubiri Kundi)",
    "Hive Frame Configuration (8 – 12 Frame Standard)":
      "Mpangilio wa Masega ya Mzinga (Kiwango cha Masega 8 – 12)",
    "Queen Presence & Breeding Data": "Uwepo wa Malkia na Takwimu za Uzalishaji",
    "Queen Present & Active": "Malkia Yupo na Ana Afya",
    "Queen Breeding Year": "Mwaka wa Uzalishaji wa Malkia",
    "Queen Marking & Origin": "Alama na Asili ya Malkia",
    "IoT Hardware Sensor Pairing": "Uunganishaji wa Kihisi cha IoT",
    "Sensor Serial / IoT Device ID": "Namba ya Kihisi / Kitambulisho cha IoT",
    "e.g. BY-KBZ-001 (Leave empty for physical ledger)":
      "mfano BY-KBZ-001 (Acha wazi kwa daftari la mkono)",
    "Bound to hardware IoT device": "Imeunganishwa na kifaa cha IoT",
    "Physical inspection ledger tracking (0 Connected)":
      "Ufuatiliaji wa daftari la ukaguzi wa mkono (0 Vimeunganishwa)",
    "Update Hive Colony": "Sasisha Kundi la Mzinga",
    "Save Hive Colony": "Hifadhi Kundi la Mzinga",
    "Search hive (e.g. beeyield 003)...": "Tafuta mzinga (mfano beeyield 003)...",
    "Paired": "Imeunganishwa",
    "Not Connected": "Haijaunganishwa",
    "Measurement: Real-time Data Synced": "Kipimo: Takwimu za Moja kwa Moja Zimesawazishwa",
    "Measurement: No device connected": "Kipimo: Hakuna kifaa kilichounganishwa",
    "Quick Tools": "Zana za Haraka",
    "Syrup Calculator for this hive": "Kikokotoo cha sharubati kwa mzinga huu",
    "FrameSense AI comb analysis for this hive": "Uchambuzi wa sega wa FrameSense AI kwa mzinga huu",
    "Edit hive colony": "Hariri kundi la mzinga",
    "Open full hive data screen": "Fungua ukurasa kamili wa takwimu za mzinga",
    "Toggle drawer preview": "Onyesha au ficha maelezo mafupi",
    "More": "Zaidi",
    "Colony strength": "Nguvu ya kundi",
    "Colony state": "Hali ya kundi",
    "Healthy (Monitored)": "Afya Njema (Inafuatiliwa)",
    "Healthy (Visual)": "Afya Njema (Ukaguzi wa Macho)",
    "Temperature in hive": "Halijoto ndani ya mzinga",
    "No Sensor": "Hakuna Kihisi",
    "Frame Architecture": "Muundo wa Masega",
    "Langstroth standard": "Kiwango cha Langstroth",
    "Hive Type": "Aina ya Mzinga",
    "Movable frames": "Masega yanayohamishika",
    "Queen Status": "Hali ya Malkia",
    "Queenless / Standby": "Hana Malkia / Inasubiri",
    "Laying worker verified": "Utagaji umethibitishwa",
    "Hardware Data": "Takwimu za Vifaa",
    "Active Link": "Muunganisho Hai",
    "0 Connected": "0 Vimeunganishwa",
    "Outside Temp:": "Halijoto ya Nje:",
    "Audit Record:": "Kumbukumbu ya Ukaguzi:",
    "Log Harvest Batch": "Rekodi Fungu la Mavuno",
    "Date": "Tarehe",
    "Floral Variety": "Aina ya Maua",
    "Moisture (% RH)": "Unyevunyevu (% RH)",
    "Save Batch": "Hifadhi Fungu",
    "Batch removed": "Fungu limeondolewa",
    "Remove batch": "Ondoa fungu",
    "No individual harvest batches recorded yet for this stand.":
      "Hakuna mafungu binafsi ya mavuno yaliyorekodiwa bado kwa mzinga huu.",
    "Edit Hive": "Hariri Mzinga",
    "Delete hive": "Futa mzinga",
    "Previous": "Iliyopita",
    "Architecture": "Muundo",
    "Queen Present": "Malkia Yupo",
    "Harvests Logged": "Mavuno Yaliyorekodiwa",
    "Inspection Status": "Hali ya Ukaguzi",
    "Actions": "Vitendo",
    "Click to toggle inline hive details": "Bofya kuonyesha au kuficha maelezo ya mzinga",
    "0 Batches": "Mafungu 0",
    "Open full hive details modal": "Fungua maelezo kamili ya mzinga",
    "Toggle inline details": "Onyesha maelezo ya ndani",
    "Drawer": "Maelezo",
    "Edit hive inline": "Hariri mzinga papo hapo",
    "Health Status:": "Hali ya Afya:",
    "No Sensors": "Hakuna Vihisi",
    "IoT Hardware Devices & Data Gateways": "Vifaa vya IoT na Malango ya Takwimu",
    "Cross-Device Sync Active (Phone · Laptop · Tablet)":
      "Usawazishaji Kwenye Vifaa Vyote Uko Hai (Simu · Kompyuta · Kishikwambi)",
    "0 connected devices · Operating under certified physical apiary inspection (Database & Cloud Synced)":
      "Vifaa 0 vimeunganishwa · Inafanya kazi chini ya ukaguzi rasmi wa mkono (Imesawazishwa na Wingu)",
    "Remove all connected sensors across phone, laptop, and tablet":
      "Ondoa vihisi vyote vilivyounganishwa kwenye simu, kompyuta, na kishikwambi",
    "Open Device Data & Pairing Tools": "Fungua Zana za Takwimu na Uunganishaji wa Vifaa",
    "Device Tools": "Zana za Vifaa",
    "Pair Hardware Device": "Unganisha Kifaa",
    "No Sensors Connected So Far": "Hakuna Vihisi Vilivyounganishwa Hadi Sasa",
    "All connected sensors have been fully cleared and verified. When you pair a new sensor, it will automatically synchronize across your phone, laptop, and tablet in real time.":
      "Vihisi vyote vilivyounganishwa vimeondolewa na kuthibitishwa. Utakapounganisha kihisi kipya, kitasawazishwa kiotomatiki kwenye simu, kompyuta, na kishikwambi chako moja kwa moja.",
    "Open Measurement Tools": "Fungua Zana za Vipimo",
    "+ Pair VitalSensor or Scale": "+ Unganisha VitalSensor au Mizani",
    "Purge All Sensor Storage": "Futa Hifadhi Yote ya Vihisi",
    "Physical Audits": "Ukaguzi wa Ana kwa Ana",
    "Brood frames & queen health manually verified.":
      "Masega ya kizazi na afya ya malkia vinathibitishwa kwa mkono.",
    "Acoustic Audits": "Ukaguzi wa Sauti",
    "Smartphone mic sound analysis supported without hardware.":
      "Uchambuzi wa sauti kwa maikrofoni ya simu unafanya kazi bila kihisi cha ziada.",
    "Zero Ghost Data": "Hakuna Takwimu Bandia",
    "No simulated or false hardware data displayed.":
      "Hakuna takwimu za kubuni au za uongo zinazoonyeshwa.",
    "Flowering Season:": "Msimu wa Kuchanua:",
    "Honey Aroma:": "Harufu ya Asali:",
    "Nectar Index:": "Kiwango cha Mbochi:",
    "TOTAL HONEY HARVESTED": "JUMLA YA ASALI ILIYOVUNWA",
    "AVERAGE MOISTURE CONTENT": "WASTANI WA KIWANGO CHA UNYEVUNYEVU",
    "Export Grade A (< 18.0% Standard)": "Daraja A ya Mauzo Nje (Kiwango < 18.0%)",
    "HONEY BOTANICAL CLASS": "AINA YA MIMEA YA ASALI",
    "Raw Acacia & Wildflower": "Asali Mbichi ya Mgunga na Maua ya Porini",
    "Cold Extracted • Unheated": "Imevunwa kwa Baridi • Haijapashwa Moto",
    "Certified Harvest Batches": "Mafungu Rasmi ya Mavuno",
    "Traceable to BeeYield Apiary in Kibwezi Kenya":
      "Inafuatiliwa hadi Shamba la Nyuki la BeeYield Kibwezi Kenya",
    "Moisture": "Unyevunyevu",
    "Quality Certification": "Cheti cha Ubora",
    "Edit Harvest Record": "Hariri Kumbukumbu ya Mavuno",
    "Cert": "Cheti",
    "Delete Harvest Record": "Futa Kumbukumbu ya Mavuno",
    "Scan Sensor Hardware QR": "Changanua QR ya Kihisi",
    "Syncing live weather...": "Inasawazisha hali ya hewa ya moja kwa moja...",
    "Outside Hive Temp": "Halijoto Nje ya Mzinga",
    "Spray": "Dawa",
    "Awaiting live weather": "Inasubiri hali ya hewa",
    "24-Hour Microclimate Forecast": "Utabiri wa Hali ya Hewa wa Saa 24",
    "5-Day Forecast": "Utabiri wa Siku 5",
    "Delete apiary": "Futa shamba la nyuki",
    "Delete": "Futa",
    "View Details": "Tazama Maelezo",
    "No apiary records found in file. Include a 'name' column.":
      "Hakuna kumbukumbu za mashamba ya nyuki zilizopatikana kwenye faili. Weka safu ya 'name'.",
    "Failed to import apiary records": "Imeshindwa kuleta kumbukumbu za mashamba ya nyuki",
    "Could not fetch GPS. Retaining current coordinates.":
      "Haikuweza kupata GPS. Majira ya sasa yamehifadhiwa.",
    "Live weather successfully synchronized from Weather API":
      "Hali ya hewa ya moja kwa moja imesawazishwa kikamilifu",
    "Live GPS coordinates detected & synced across your apiaries":
      "Majira ya GPS yamegunduliwa na kusawazishwa kwenye mashamba yako",
    "Please enter an apiary name": "Tafadhali weka jina la shamba la nyuki",
    "Apiary details updated successfully": "Taarifa za shamba la nyuki zimesasishwa kikamilifu",
    "BeeYield • Apiary Stations": "BeeYield • Vituo vya Mashamba ya Nyuki",
    "Timothy's BeeYield Apiary Stations": "Vituo vya Mashamba ya Nyuki vya Timothy",
    "Open-Meteo Live API": "API ya Moja kwa Moja ya Open-Meteo",
    "Click any apiary to view user-synced hives, botanical forage ecosystem, and verified honey harvests":
      "Bofya shamba lolote kuona mizinga iliyosawazishwa, mfumo wa mimea ya malisho, na mavuno yaliyothibitishwa",
    "Import apiary records from CSV or JSON": "Leta kumbukumbu za mashamba kutoka CSV au JSON",
    "Importing...": "Inaleta...",
    "Import Records": "Leta Kumbukumbu",
    "Refresh Live Weather from API": "Sasisha Hali ya Hewa ya Moja kwa Moja",
    "Add Apiary": "Ongeza Shamba",
    "Managed Apiaries": "Mashamba Yanayosimamiwa",
    "Active foraging sites": "Maeneo hai ya malisho ya nyuki",
    "Active Hives": "Mizinga Hai",
    "Total Coverage": "Jumla ya Eneo",
    "Pollination radius": "Masafa ya uchavushaji",
    "Current Weather": "Hali ya Hewa Sasa",
    "Open-Meteo Synced": "Imesawazishwa na Open-Meteo",
    "Search apiary, location, forage flora...": "Tafuta shamba, eneo, mimea ya malisho...",
    "No apiaries found": "Hakuna mashamba ya nyuki yaliyopatikana",
    "Try adjusting your search query or add a new apiary station.":
      "Jaribu kurekebisha utafutaji wako au ongeza kituo kipya cha shamba la nyuki.",
  },

  patterns: [
    // --- Apiary Form & GPS ---
    {
      regex: /^Found:\s*(.+)$/i,
      replace: (m) => `Imepatikana: ${m[1]}`,
    },
    {
      regex: /^Synced to live GPS:\s*(.+)$/i,
      replace: (m) => `Imesawazishwa na GPS moja kwa moja: ${m[1]}`,
    },
    {
      regex: /^Could not detect GPS:\s*(.+)$/i,
      replace: (m) => `Haikuweza kupata GPS: ${m[1]}`,
    },
    {
      regex: /^GPS synced & updated:\s*(.+)$/i,
      replace: (m) => `GPS imesawazishwa na kusasishwa: ${m[1]}`,
    },
    {
      regex: /^Geolocation error:\s*(.+)$/i,
      replace: (m) => `Hitilafu ya GPS: ${m[1]}`,
    },
    {
      regex: /^Site topography & weather synced \((.+)\)$/i,
      replace: (m) => `Mandhari na hali ya hewa ya eneo zimesawazishwa (${m[1]})`,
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
      replace: (m) => `Hisia halisi ${m[1]}`,
    },
    {
      regex: /^Feels\s+(.+)$/i,
      replace: (m) => `Hisia ${m[1]}`,
    },
    {
      regex: /^(\d+(?:\.\d+)?)h wet$/i,
      replace: (m) => `Saa ${m[1]} za mvua`,
    },
    {
      regex: /^Gusts\s+(\d+(?:\.\d+)?)\s*km\/h$/i,
      replace: (m) => `Mipigo ${m[1]} km/h`,
    },
    {
      regex: /^Surface\s+(\d+)\s*hPa$/i,
      replace: (m) => `Uso wa ardhi ${m[1]} hPa`,
    },
    {
      regex: /^(\d+(?:\.\d+)?)\s*hPa MSL(?:\s*\(([^)]+)\))?$/i,
      replace: (m) => `${m[1]} hPa MSL${m[2] ? ` (${m[2]})` : ""}`,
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
      replace: (m) => `Msongo wa joto: saa ${m[1]}`,
    },
    {
      regex: /^Balance:\s*([+\-]?\d+(?:\.\d+)?)\s*mm$/i,
      replace: (m) => `Uwiano: ${m[1]} mm`,
    },
    {
      regex: /^Bal\s+([+\-]?\d+(?:\.\d+)?)\s*mm$/i,
      replace: (m) => `Uwiano ${m[1]} mm`,
    },
    {
      regex: /^Water bal\s+([+\-]?\d+(?:\.\d+)?)\s*mm$/i,
      replace: (m) => `Uwiano wa maji ${m[1]} mm`,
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
      replace: (m) => `Majani yenye unyevu: saa ${m[1]} leo`,
    },
    {
      regex: /^80m canopy:\s*(\d+(?:\.\d+)?)\s*km\/h$/i,
      replace: (m) => `Kilele mita 80: ${m[1]} km/h`,
    },
    {
      regex: /^Moisture\s+(\d+)%\s*\((3–9cm|top)\)$/i,
      replace: (m) =>
        `Unyevu ${m[1]}% (${m[2].toLowerCase() === "top" ? "juu" : "sm 3–9"})`,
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
      replace: (m) => `Hali ya Hewa ya Uchavushaji ya Kila Siku · ${m[1]}`,
    },
    {
      regex: /^Live Weather \((.+)\)$/i,
      replace: (m) => `Hali ya Hewa Moja kwa Moja (${m[1]})`,
    },
    {
      regex: /^\/\s*(\d+(?:\.\d+)?)h day$/i,
      replace: (m) => `/ saa ${m[1]} za mchana`,
    },
    {
      regex: /^(Optimal|Moderate|Restricted)\s+bee flight \(modeled\)$/i,
      replace: (m) => {
        const map: Record<string, string> = {
          optimal: "Kuruka bora kwa nyuki (kadirio)",
          moderate: "Kuruka kwa wastani (kadirio)",
          restricted: "Kuruka kumezuiliwa (kadirio)",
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
          rising: "Shinikizo linapanda",
          falling: "Shinikizo linashuka",
          steady: "Shinikizo limetulia",
          "falling fast": "Shinikizo linashuka haraka",
          "rising fast": "Shinikizo linapanda haraka",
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
        `Takwimu za Hali ya Hewa za Kila Mzinga (${m[1]} ${Number(m[1]) === 1 ? "Mzinga" : "Mizinga"})`,
    },
    {
      regex: /^\+(\d+)\s+additional hives in this apiary receiving the same daily weather attribution\.$/i,
      replace: (m) =>
        `+Mizinga ${m[1]} zaidi katika shamba hili inapokea takwimu hizohizo za hali ya hewa kila siku.`,
    },

    // --- Site Microclimate & Topography Banner ---
    {
      regex: /^Live Site Microclimate, Topography & Anomaly Guard\s*·\s*(.+)$/i,
      replace: (m) => `Hali ya Hewa Ndogo, Mandhari na Mlinzi wa Hitilafu · ${m[1]}`,
    },
    {
      regex: /^Lapse\s+([+\-]?\d+(?:\.\d+)?)°C$/i,
      replace: (m) => `Mabadiliko ya joto ${m[1]}°C`,
    },
    {
      regex: /^Terrain\s*×(\d+(?:\.\d+)?)$/i,
      replace: (m) => `Mandhari ×${m[1]}`,
    },
    {
      regex: /^(\d+)\s+active anomal(?:y|ies)$/i,
      replace: (m) =>
        Number(m[1]) === 1 ? "Hitilafu 1 hai" : `Hitilafu ${m[1]} hai`,
    },

    // --- BeeYield Hives View & Table ---
    {
      regex: /^Hive Colony Detail:\s*(.+)$/i,
      replace: (m) => `Maelezo ya Kundi la Mzinga: ${m[1]}`,
    },
    {
      regex: /^(\d+)\s+Active$/i,
      replace: (m) => `${m[1]} Hai`,
    },
    {
      regex: /^Colonies\s*\((\d+)\)$/i,
      replace: (m) => `Makundi (${m[1]})`,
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
      replace: (m) => `Vifaa vya IoT (${m[1]})`,
    },
    {
      regex: /^All Frame Sizes\s*\((\d+)\)$/i,
      replace: (m) => `Ukubwa Wote wa Masega (${m[1]})`,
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
      replace: (m) => `Jumla ya kilo ${m[1]} (mafungu ${m[2]})`,
    },
    {
      regex: /^Hive\s+([A-Z0-9\-_]+)\s+deleted$/i,
      replace: (m) => `Mzinga ${m[1]} umefutwa`,
    },
    {
      regex: /^Hive\s+([A-Z0-9\-_]+)\s+updated successfully$/i,
      replace: (m) => `Mzinga ${m[1]} umesasishwa kikamilifu`,
    },
    {
      regex: /^Hive\s+([A-Z0-9\-_]+)\s+successfully deleted$/i,
      replace: (m) => `Mzinga ${m[1]} umefutwa kikamilifu`,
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
      replace: (m) => `Imebainishwa: ${m[1]}`,
    },
    {
      regex: /^Apisense Sensor\s+(.+)$/i,
      replace: (m) => `Kihisi cha Apisense ${m[1]}`,
    },
    {
      regex: /^(\d+)\s+hardware IoT devices streaming live data\s*·\s*Synced on phone, laptop, and tablet$/i,
      replace: (m) =>
        `Vifaa ${m[1]} vya IoT vinatuma takwimu moja kwa moja · Vimesawazishwa kwenye simu, kompyuta na kishikwambi`,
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
        `Asali inakomaa · Mizinga ${m[1]} kati ya ${m[2]} inayofuatiliwa iko tayari`,
    },
    {
      regex: /^Historical Season\s*·\s*All\s+(\d+)\s+monitored hives harvested$/i,
      replace: (m) => `Msimu Uliopita · Mizinga yote ${m[1]} inayofuatiliwa imevunwa`,
    },
    {
      regex: /^Certified extraction records from Season\s+(\d{4})\.\s*Verified against Apisense data scales and refractometer logs\.$/i,
      replace: (m) =>
        `Kumbukumbu rasmi za uvunaji za Msimu wa ${m[1]}. Zimethibitishwa kwa mizani ya Apisense na kipimo cha unyevunyevu.`,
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
        `Mizani imegundua kupungua kwa uzito wa takriban kilo ${m[1]}. Kiasi gani kilikuwa asali? Thibitisha mavuno katika matukio ya kila mzinga.`,
    },
    {
      regex: /^Best-producing hives\s*•\s*(\d{4})$/i,
      replace: (m) => `Mizinga inayozalisha zaidi • ${m[1]}`,
    },
    {
      regex: /^Confirmed\s+(\d+(?:\.\d+)?)\s*kg harvest batch for\s+(.+)\.$/i,
      replace: (m) => `Fungu la mavuno la kilo ${m[1]} limethibitishwa kwa ${m[2]}.`,
    },
    {
      regex: /^~(\d+(?:\.\d+)?)\s*kg est\.$/i,
      replace: (m) => `~kilo ${m[1]} makadirio`,
    },

    // --- IoT Colony Health Status Card ---
    {
      regex: /^(.+)\s*·\s*No Telemetry Data$/i,
      replace: (m) => `${m[1]} · Hakuna Takwimu za Vihisi`,
    },
    {
      regex: /^(\d+)\s+Live Sensors?$/i,
      replace: (m) =>
        Number(m[1]) === 1 ? "Kihisi 1 Hai" : `Vihisi ${m[1]} Hai`,
    },
    {
      regex: /^Synced\s+(.+)$/i,
      replace: (m) => `Imesawazishwa ${m[1]}`,
    },

    // --- Frame Accounting Ledger Card ---
    {
      regex: /^Every frame across\s+(\d+)\s+IoT-synced hives?\s+accounted for\s*·\s*Grade-A standard ≥ 8 bee frames & ≥ 4 brood frames \(Delaplane & Mayer 2000\)$/i,
      replace: (m) =>
        `Kila sega katika ${Number(m[1]) === 1 ? "mzinga 1 uliosawazishwa" : `mizinga ${m[1]} iliyosawazishwa`} na IoT limehesabiwa · Kiwango cha Daraja A ≥ masega 8 ya nyuki na ≥ masega 4 ya kizazi (Delaplane & Mayer 2000)`,
    },
    {
      regex: /^FPA Target Met \(\+(\d+(?:\.\d+)?)\s*fr surplus\)$/i,
      replace: (m) => `Lengo la FPA Limefikiwa (Ziada ya masega +${m[1]})`,
    },
    {
      regex: /^(\d+(?:\.\d+)?)\s+Effective Frames Short$/i,
      replace: (m) => `Upungufu wa Masega ${m[1]} Yanayofanya Kazi`,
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
      replace: (m) => `Punguza masega ya kizazi kwa ${m[1]}`,
    },
    {
      regex: /^Increase brood frames for\s+(.+)$/i,
      replace: (m) => `Ongeza masega ya kizazi kwa ${m[1]}`,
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
      replace: (m) => `Orodha ya Makundi (${m[1]})`,
    },
    {
      regex: /^Feeding Ledger\s*\((\d+)\)$/i,
      replace: (m) => `Daftari la Ulishaji (${m[1]})`,
    },
    {
      regex: /^Scan History\s*\((\d+)\)$/i,
      replace: (m) => `Historia ya Uchambuzi (${m[1]})`,
    },
    {
      regex: /^Notes Ledger\s*\((\d+)\)$/i,
      replace: (m) => `Daftari la Maelezo (${m[1]})`,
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
      replace: (m) => `Mizinga ${m[1]} Imerekodiwa`,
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
      replace: (m) => `Uwezo Jumla wa Mizinga ${m[1]}`,
    },
    {
      regex: /^Harvest Extractions\s*\((\d+)\s+batches\)$/i,
      replace: (m) => `Mavuno ya Asali (mafungu ${m[1]})`,
    },
    {
      regex: /^Across\s+(\d+)\s+Verified Harvest Cycles$/i,
      replace: (m) => `Katika Mizunguko ${m[1]} ya Mavuno Iliyothibitishwa`,
    },
    {
      regex: /^Synced:\s*(.+)$/i,
      replace: (m) => `Imesawazishwa: ${m[1]}`,
    },
    {
      regex: /^Sync:\s*(.+)$/i,
      replace: (m) => `Usawazishaji: ${m[1]}`,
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
      replace: (m) => `Sajili kundi jipya la nyuki katika ${m[1]}`,
    },
    {
      regex: /^Record New (?:Certified )?Extraction for\s+(.+)$/i,
      replace: (m) => `Rekodi Uvunaji Mpya Rasmi kwa ${m[1]}`,
    },
    {
      regex: /^Inspection Date:\s*(.+)$/i,
      replace: (m) => `Tarehe ya Ukaguzi: ${m[1]}`,
    },
    {
      regex: /^No physical inspection recorded for\s+(.+)\s+yet\.$/i,
      replace: (m) => `Hakuna ukaguzi wa mkono uliorekodiwa kwa ${m[1]} bado.`,
    },
    {
      regex: /^No feeding records yet for\s+(.+)$/i,
      replace: (m) => `Hakuna kumbukumbu za ulishaji bado kwa ${m[1]}`,
    },
    {
      regex: /^No notes logged yet for\s+(.+)$/i,
      replace: (m) => `Hakuna maelezo yaliyorekodiwa bado kwa ${m[1]}`,
    },
    {
      regex: /^Log Observation for\s+(.+)$/i,
      replace: (m) => `Rekodi Uchunguzi kwa ${m[1]}`,
    },
    {
      regex: /^Record Nutritional Feed to\s+(.+)$/i,
      replace: (m) => `Rekodi Ulishaji wa Lishe kwa ${m[1]}`,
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
      replace: (m) => `Masega ${m[1]} ya Kizazi Yamethibitishwa`,
    },
    {
      regex: /^(\d+)\s+covered brood comb frames verified in active hive cavity$/i,
      replace: (m) => `Masega ${m[1]} ya kizazi kilichofunikwa yamethibitishwa ndani ya mzinga hai`,
    },
    {
      regex: /^Paired sensor:\s*(.+)$/i,
      replace: (m) => `Kihisi kimeunganishwa: ${m[1]}`,
    },
    {
      regex: /^Scanned hardware code:\s*(.+)$/i,
      replace: (m) => `Msimbo wa kifaa umechanganuliwa: ${m[1]}`,
    },
    {
      regex: /^Pair Sensor to\s+(.+)$/i,
      replace: (m) => `Unganisha Kihisi Kwenye ${m[1]}`,
    },
    {
      regex: /^Register & Pair IoT Device —\s*(.+)$/i,
      replace: (m) => `Sajili na Unganisha Kifaa cha IoT — ${m[1]}`,
    },
    {
      regex: /^Fetching live climate for\s+(.+)\.\.\.$/i,
      replace: (m) => `Inaleta hali ya hewa ya moja kwa moja ya ${m[1]}...`,
    },
    {
      regex: /^(\d+(?:\.\d+)?)°C Outside Hive Temp \((.+)\)$/i,
      replace: (m) => `Halijoto Nje ya Mzinga ${m[1]}°C (${m[2]})`,
    },
    {
      regex: /^(\d+)\s+connected hardware IoT devices in\s+(.+)\s*·\s*Real-time synchronized across all screens$/i,
      replace: (m) =>
        `Vifaa ${m[1]} vya IoT vimeunganishwa katika ${m[2]} · Vimesawazishwa moja kwa moja kwenye vifaa vyote`,
    },
    {
      regex: /^(.+)'s BeeYield Apiary Stations$/i,
      replace: (m) => `Vituo vya Mashamba ya Nyuki vya ${m[1]}`,
    },
    {
      regex: /^Imported\s+(\d+)\s+apiary record\(s\) into your dashboard$/i,
      replace: (m) => `Kumbukumbu ${m[1]} za mashamba ya nyuki zimeletwa kwenye ubao wako wa udhibiti`,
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
          : `Fungu la mavuno ya asali la kilo ${m[1]} limerekodiwa`,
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
