import { useState } from "react";
import { motion } from "framer-motion";
import {
    Scale, Thermometer, Mic, Signal, Zap, Shield, LayoutDashboard,
    Wifi, MapPin, Cpu, Sun, Battery, CloudUpload, Bell, ChevronDown,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";

/* ── How the PLIP field station & paired hive scale work ─────────────────── */
const HOW_STEPS = [
    {
        icon: Scale,
        title: "1. Sits under the hive",
        body: "Under-hive load-cell scale hardware from our partner Intelligent Hives integrates directly with the BeeYield Pollination & Land Intelligence Platform (PLIP). The hive rests on its aluminium frame so every weight shift (nectar inflow, harvest, swarming) is recorded to 0.1 kg.",
    },
    {
        icon: Thermometer,
        title: "2. Senses the colony",
        body: "IoT devices inside the hive measure temperature and humidity, and a microphone listens to the colony. Bee sound (up to 3 kHz) tells us if the colony is calm, stressed, queenless or about to swarm.",
    },
    {
        icon: Signal,
        title: "3. Sends data by itself",
        body: "A built-in cellular modem (LTE Cat-M1 / NB-IoT, with 2G fallback) uploads the readings automatically. No Wi-Fi or phone needed at the apiary. It ships with a roaming SIM, or you can use a local SIM.",
    },
    {
        icon: Sun,
        title: "4. Runs on the sun",
        body: "Two 18650 batteries are topped up by the included solar panel through an MPPT charger. Between uploads the device sleeps, so it can run for up to 5 months on battery alone.",
    },
    {
        icon: LayoutDashboard,
        title: "5. Shows up in BeeYield",
        body: "Everything lands in the BeeYield Dashboard (web) and the BeeYield mobile app (Android/iOS): live charts, daily reports, weight-change alerts and anomaly notifications.",
    },
];

/* ── Full technical specifications ─────────────────────────────────────── */
type SpecGroup = { title: string; icon: typeof Scale; rows: [string, string][] };

const SPEC_GROUPS: SpecGroup[] = [
    {
        title: "Device & Measurement",
        icon: Scale,
        rows: [
            ["Device type", "Intelligent Hives electronic hive scale hardware integrated with BeeYield PLIP cellular telemetry & cloud"],
            ["Weight", "Up to 150 kg · 0.1 kg resolution · accuracy ±1 to 5 %"],
            ["Scale TCO", "0.1 % F.S / 10 °C"],
            ["Temperature sensor", "-50 °C to +120 °C (±0.1 °C)"],
            ["Humidity sensor", "0 to 100 % RH (±0.1 % RH), -40 °C to +80 °C"],
            ["Acoustic sensor", "Bee activity analysis, frequency range up to 3 kHz"],
        ],
    },
    {
        title: "Cellular Connectivity",
        icon: Signal,
        rows: [
            ["Modem", "Integrated GSM/LTE: NB-IoT / LTE Cat-M1 / 2G fallback"],
            ["LTE Cat-M1 bands", "B1/B2/B3/B4/B5/B8/B12/B13/B18/B19/B20/B26/B28/B39"],
            ["NB-IoT bands", "B1/B2/B3/B5/B8/B12/B13/B17/B18/B19/B20/B26/B28"],
            ["GPRS / EDGE", "850 / 900 / 1800 / 1900 MHz"],
            ["SIM", "Nano-SIM slot · roaming SIM included, replaceable with local SIM"],
            ["Antenna", "SMA connector"],
        ],
    },
    {
        title: "Data Rates & Protocols",
        icon: CloudUpload,
        rows: [
            ["LTE Cat-M1", "Uplink 375 kbps / downlink 300 kbps"],
            ["NB-IoT", "Uplink 66 kbps / downlink 34 kbps"],
            ["EDGE / GPRS", "Up to 236.8 kbps / up to 85.6 kbps"],
            ["Protocols", "HTTP, HTTPS, MQTT, CoAP, LWM2M, TCP, UDP, TLS"],
            ["Destination", "Automatic upload to BeeYield Cloud"],
        ],
    },
    {
        title: "Wireless & Location",
        icon: Wifi,
        rows: [
            ["Wi-Fi", "IEEE 802.11 b/g/n"],
            ["Bluetooth", "v4.2 BR/EDR + BLE (pairs with Apisense & upcoming BeeYield Sense modules)"],
            ["Positioning", "GPS / GLONASS / BeiDou / LBS"],
            ["Hardware interfaces", "UART, SPI, SDIO, I2C, PWM, I2S, ADC"],
        ],
    },
    {
        title: "Power & Energy",
        icon: Battery,
        rows: [
            ["Battery", "2 × LG MJ1 18650 Li-Ion (3500 mAh each, 3.65 V, 10 A)"],
            ["Solar input", "18 V / 0.28 A (panel included) with MPPT controller"],
            ["Main power", "5 V / 2 A (USB Type-C)"],
            ["Charging temperature", "0 °C to +45 °C"],
            ["Autonomy", "Up to 5 months (depending on conditions and mode)"],
            ["Energy saving", "Standby + configurable transmission intervals · OTA firmware updates"],
        ],
    },
    {
        title: "Housing & Compliance",
        icon: Shield,
        rows: [
            ["Enclosure", "Weather-resistant, IP66"],
            ["Materials", "Industrial ABS casing with aluminium support frame"],
            ["Operating temperature", "-20 °C to +50 °C"],
            ["Certifications", "Wi-Fi Alliance, BQB, FCC, RE Directive 2014/53/EU"],
        ],
    },
];

const HIGHLIGHTS = [
    { icon: Scale, label: "150 kg", sub: "0.1 kg resolution" },
    { icon: Signal, label: "LTE-M / NB-IoT", sub: "2G fallback" },
    { icon: Battery, label: "5 months", sub: "battery autonomy" },
    { icon: Shield, label: "IP66", sub: "weatherproof" },
    { icon: MapPin, label: "GPS", sub: "anti-theft location" },
    { icon: Mic, label: "3 kHz", sub: "acoustic analysis" },
];

export const PlipDeviceSpecsSection = () => {
    const [open, setOpen] = useState(true);

    return (
        <section id="plip-device" className="py-14 sm:py-24 bg-white relative overflow-x-clip">
            <div className="container mx-auto px-4 sm:px-6">
                {/* Header */}
                <div className="text-center max-w-3xl mx-auto mb-10 sm:mb-16">
                    <Badge className="bg-beeyield-green/10 text-beeyield-green border-none mb-5 sm:mb-6 px-5 py-2 font-semibold text-xs rounded-full">
                        BeeYield PLIP &amp; Intelligent Hives Scale Hardware
                    </Badge>
                    <h2 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-neutral-900 mb-4 sm:mb-6">
                        How the <span className="text-beeyield-green">PLIP field station</span> works
                    </h2>
                    <p className="text-base sm:text-lg text-neutral-600 leading-relaxed">
                        BeeYield&apos;s <strong className="text-neutral-900">Pollination &amp; Land Intelligence Platform (PLIP)</strong> software
                        and cellular field station pair with under-hive load-cell scale hardware from our hardware partner{" "}
                        <a
                            href="https://intelligenthives.eu/"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-semibold text-beeyield-green hover:underline"
                        >
                            Intelligent Hives
                        </a>{" "}
                        to weigh colonies, monitor acoustics, temperature, and humidity, and stream everything to the{" "}
                        <strong className="text-neutral-900">BeeYield Cloud &amp; Dashboard</strong> without opening the hive.
                    </p>
                </div>

                {/* Highlights strip */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4 max-w-6xl mx-auto mb-12 sm:mb-16">
                    {HIGHLIGHTS.map(({ icon: Icon, label, sub }) => (
                        <div key={label} className="rounded-2xl border border-neutral-200/80 bg-[#FAFAF8] p-4 sm:p-5 text-center min-w-0">
                            <Icon className="h-5 w-5 text-beeyield-green mx-auto mb-2.5" />
                            <div className="text-base sm:text-lg font-bold text-neutral-900">{label}</div>
                            <div className="text-xs text-neutral-600 font-medium">{sub}</div>
                        </div>
                    ))}
                </div>

                {/* Step-by-step */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 sm:gap-6 max-w-7xl mx-auto mb-12 sm:mb-16">
                    {HOW_STEPS.map(({ icon: Icon, title, body }, i) => (
                        <motion.div
                            key={title}
                            initial={{ opacity: 0, y: 20 }}
                            whileInView={{ opacity: 1, y: 0 }}
                            viewport={{ once: true }}
                            transition={{ delay: i * 0.08 }}
                            className="rounded-2xl border border-neutral-200/80 bg-white p-5 sm:p-6 shadow-xs hover:border-beeyield-green/30 transition-colors min-w-0"
                        >
                            <div className="inline-flex p-3.5 rounded-xl bg-beeyield-green/10 text-beeyield-green mb-4">
                                <Icon className="h-5 w-5" />
                            </div>
                            <h3 className="text-base font-bold text-neutral-900 mb-2.5">{title}</h3>
                            <p className="text-sm text-neutral-700 leading-relaxed">{body}</p>
                        </motion.div>
                    ))}
                </div>

                {/* Dashboard callout */}
                <div className="max-w-5xl mx-auto mb-12 sm:mb-16 rounded-2xl bg-[#F9F7F2] border border-amber-200/70 text-neutral-900 p-5 sm:p-8 md:p-10 grid grid-cols-1 md:grid-cols-3 gap-6 shadow-xs">
                    <div className="md:col-span-1">
                        <div className="inline-flex p-3 rounded-xl bg-beeyield-green/10 text-beeyield-green mb-4">
                            <LayoutDashboard className="h-6 w-6" />
                        </div>
                        <h3 className="text-xl font-bold text-neutral-900 mb-2">Data &amp; App</h3>
                        <p className="text-sm text-neutral-700 leading-relaxed">
                            Readings are uploaded automatically to the BeeYield Cloud.
                        </p>
                    </div>
                    <ul className="md:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 text-sm">
                        {[
                            [LayoutDashboard, "BeeYield Dashboard (web)"],
                            [Cpu, "BeeYield mobile app (Android / iOS)"],
                            [Bell, "Weight-change & anomaly alerts"],
                            [CloudUpload, "Charts and daily reports"],
                        ].map(([Icon, text]) => {
                            const I = Icon as typeof Scale;
                            return (
                                <li key={text as string} className="flex items-center gap-3 rounded-xl bg-white border border-amber-200/60 px-4 py-3 text-neutral-900 font-medium shadow-xs min-w-0">
                                    <I className="h-4 w-4 text-beeyield-green shrink-0" />
                                    <span className="min-w-0">{text as string}</span>
                                </li>
                            );
                        })}
                    </ul>
                </div>

                {/* Spec sheet */}
                <div className="max-w-6xl mx-auto">
                    <button
                        type="button"
                        onClick={() => setOpen((o) => !o)}
                        className="w-full min-h-[48px] flex items-center justify-between gap-3 rounded-2xl border border-neutral-200 bg-white px-4 sm:px-6 py-3.5 sm:py-4 mb-6 text-left hover:bg-neutral-50 transition-colors"
                        aria-expanded={open}
                    >
                        <span className="flex items-center gap-3 min-w-0">
                            <Zap className="h-5 w-5 text-beeyield-green shrink-0" />
                            <span className="font-bold text-sm sm:text-base text-neutral-900">PLIP Device: Full Technical Specifications</span>
                        </span>
                        <ChevronDown className={`h-5 w-5 text-neutral-600 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
                    </button>

                    {open && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
                            {SPEC_GROUPS.map(({ title, icon: Icon, rows }) => (
                                <div key={title} className="rounded-2xl border border-neutral-200/80 bg-[#FAFAF8] overflow-hidden min-w-0">
                                    <div className="flex items-center gap-3 px-4 sm:px-6 py-3.5 sm:py-4 border-b border-neutral-200/80 bg-white">
                                        <Icon className="h-4 w-4 text-beeyield-green shrink-0" />
                                        <h4 className="text-xs sm:text-sm font-bold text-neutral-900 uppercase tracking-wider">{title}</h4>
                                    </div>
                                    <dl className="divide-y divide-neutral-200/70">
                                        {rows.map(([k, v]) => (
                                            <div key={k} className="grid grid-cols-1 sm:grid-cols-5 gap-1 sm:gap-4 px-4 sm:px-6 py-3 text-sm">
                                                <dt className="sm:col-span-2 text-neutral-600 font-medium">{k}</dt>
                                                <dd className="sm:col-span-3 text-neutral-900 break-words min-w-0">{v}</dd>
                                            </div>
                                        ))}
                                    </dl>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </section>
    );
};

export default PlipDeviceSpecsSection;
