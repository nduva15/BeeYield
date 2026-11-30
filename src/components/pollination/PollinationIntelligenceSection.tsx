import { useState } from "react";
import { Link } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  Signal, Cpu, Satellite, CloudSun,
  FlaskConical, Hexagon, TrendingUp,
  MapPin, Activity, Compass, History, GitCompare, ArrowRight,
  ShieldCheck, Handshake, CheckCircle2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";

/* ────────────────────────────────────────────────────────────────────
   In-Hive Pollination Architecture — BeeYield
   Pairs internal colony telemetry (temperature, acoustics, load-cell
   weight) with canopy flight tracking, orbital crop imagery, and local
   weather to keep pollination measurable throughout bloom.
   ──────────────────────────────────────────────────────────────────── */

type Variant = "in_land" | "in_hive";

interface Props {
  /** Which page hosts the section — tweaks emphasis & default signal tab. */
  variant?: Variant;
  /** DOM id of the contact form to scroll to from the CTA. */
  formId?: string;
}

/* ── Authentic BeeYield field photos (same archive as Our Story) ───── */
const PHOTOS = {
  apiaryRow: "/images/story/hives/apiary-langstroth-row.jpg",
  langstrothCloseup: "/images/story/hives/yellow-langstroth-closeup.jpg",
  apiaryField1: "/images/story/hives/apiary-hive-field-1.jpg",
  apiaryField2: "/images/story/hives/apiary-hive-field-2.jpg",
  beekeeperTwilight: "/images/story/hives/beekeeper-inspection-twilight.jpg",
  acaciaCanopy: "/images/story/hives/acacia-canopy-traditional-hives.jpg",
  deployedHive1: "/images/story/deployed-hive-antenna-1.png",
  deployedHive2: "/images/story/deployed-hive-antenna-2.png",
  apisenseCluster: "/images/story/apisense-bees-cluster-1.png",
  apisenseCloseup: "/images/story/apisense-bees-closeup-2.png",
  solarGateway: "/images/pollination/gateway-solar-node.png",
  hiveScale: "/images/pollination/hive-scale-loadcell.png",
  combProbe: "/images/pollination/hive-comb-inspection-8.png",
};

const MOSAIC = [
  { src: PHOTOS.apiaryRow, tag: "Active apiary", caption: "Langstroth colonies on raised stands, Makueni", big: true },
  { src: PHOTOS.deployedHive1, tag: "Field link", caption: "Solar telemetry module on a field hive" },
  { src: PHOTOS.hiveScale, tag: "In-hive", caption: "Load-cell scale tracking nectar flow" },
  { src: PHOTOS.langstrothCloseup, tag: "Colony boxes", caption: "Locally built, painted for thermal control" },
  { src: PHOTOS.beekeeperTwilight, tag: "Apiary crew", caption: "Evening colony inspection" },
];

const TIERS = [
  {
    tag: "Tier 1",
    status: "live" as const,
    icon: Hexagon,
    title: "Colony readiness & foraging reach",
    lead: "Verify that colonies are thriving inside the box and actively working the target crop.",
    questions: [
      "Are brood warmth, hive mass, and acoustic stability holding strong?",
      "Are worker bees leaving the stands to visit target blossoms?",
      "Which orchard rows see steady traffic and which pockets stay quiet?",
    ],
    body: "BeeYield in-hive telemetry logs brood temperature, weight shifts, and colony sound alongside canopy flight sensors — giving proof of real pollination effort rather than a count of delivered boxes.",
    accent: "emerald",
    image: PHOTOS.apisenseCluster,
    imageAlt: "Worker bees clustered around a BeeYield in-hive sensor probe",
  },
  {
    tag: "Tier 2",
    status: "live" as const,
    icon: Satellite,
    title: "Crop, canopy & climate context",
    lead: "Separate hive shortfalls from external bloom and weather shifts.",
    questions: [
      "Has the orchard entered peak floral receptivity?",
      "Do ambient heat, gusts, and rain support safe foraging flight?",
      "Could neighboring trees or wildflowers be pulling workers off-crop?",
      "Is slower traffic caused by hive health, bloom timing, or weather?",
    ],
    body: "Orbital vegetation tracking, flowering curves, and hourly Open-Meteo forecasts sit directly beside hive readings — helping teams tell a windy, overcast morning apart from an underperforming colony.",
    accent: "amber",
    image: PHOTOS.apiaryField2,
    imageAlt: "BeeYield hives placed in the surrounding forage landscape",
  },
  {
    tag: "Tier 3 · Research",
    status: "rnd" as const,
    icon: TrendingUp,
    title: "Fruit set & harvest modeling",
    lead: "Link seasonal pollination records with expected tonnage and crop grade.",
    questions: [
      "Did cumulative bee visits clear the threshold for this crop?",
      "What level of early fruit set can this bloom traffic sustain?",
      "What harvest volume does current colony output point toward?",
      "How does even orchard coverage shape fruit size and market grade?",
    ],
    body: "Together with partner farms and agronomy researchers, we are calibrating crop-specific models that connect multi-week hive and canopy logs to fruit set, total tonnage, and export grade.",
    accent: "violet",
    image: PHOTOS.combProbe,
    imageAlt: "Top-down view of brood frames in a precision-pollination hive",
  },
];

const SIGNALS = [
  {
    id: "hive",
    where: "Inside the hive",
    title: "Colony vital signs",
    icon: Cpu,
    body: "In-hive Apisense VitalSensor probes (with BeeYield Sense expansion coming soon) continuously measure brood-nest warmth, humidity, load-cell weight, and acoustic patterns — catching queen failure, chilled brood, or pre-swarm buildup before pollination stalls.",
    metrics: [["Brood core", "34–35 °C"], ["Weight Δ", "Nectar flow"], ["Acoustics", "Queen status"]],
    image: PHOTOS.apisenseCloseup,
    caption: "Forager bee walking across a BeeYield sensor board",
  },
  {
    id: "field",
    where: "Across the crop",
    title: "Canopy foraging traffic",
    icon: Signal,
    body: "Solar acoustic stations positioned along orchard blocks filter honeybee wingbeat frequencies (≈180–240 Hz) from wind and farm machinery, logging real blossom traffic across the canopy.",
    metrics: [["Flights / min", "Per station"], ["Block share", "Zone spread"], ["Peak hours", "Daily curve"]],
    image: PHOTOS.deployedHive2,
    caption: "Solar telemetry stand at an orchard boundary",
  },
  {
    id: "space",
    where: "Orbital views",
    title: "Vegetation & bloom imagery",
    icon: Satellite,
    body: "Sentinel-2 multispectral passes map orchard vigor, flowering stages, and nearby forage corridors — highlighting when surrounding greenery starts competing for your bees.",
    metrics: [["NDVI", "5-day pass"], ["Bloom curve", "% open"], ["Forage map", "2 km radius"]],
    image: PHOTOS.apiaryField1,
    caption: "Apiary yard and surrounding floral corridor",
  },
  {
    id: "weather",
    where: "Local climate",
    title: "Flight-window conditions",
    icon: CloudSun,
    body: "Hourly Open-Meteo temperature, wind speed, rainfall, and solar intensity calculate effective daily flight windows so weather pauses are never confused with colony decline.",
    metrics: [["Flight hours", "Daily total"], ["Wind limit", "< 18 km/h"], ["Min temp", "> 13 °C"]],
    image: PHOTOS.solarGateway,
    caption: "Autonomous solar LTE gateway in the apiary yard",
  },
] as const;

const PIPELINE_STEPS = [
  { step: "01", label: "Hive & canopy readings" },
  { step: "02", label: "Block-level patterns" },
  { step: "03", label: "Orchard coverage view" },
  { step: "04", label: "Timely field adjustments" },
] as const;

const COVERAGE_CAPABILITIES = [
  {
    icon: MapPin,
    title: "Orchard & apiary map",
    body: "Track active hive drop-points alongside real-time foraging hotspots across every block of the farm.",
  },
  {
    icon: Activity,
    title: "Coverage & tempo trends",
    body: "Follow how in-hive strength and blossom visitation rise or dip by zone throughout the bloom window.",
  },
  {
    icon: CloudSun,
    title: "Bloom & climate overlay",
    body: "Inspect hourly weather, flowering progress, and satellite crop vigor right next to colony telemetry.",
  },
  {
    icon: Compass,
    title: "Placement & care alerts",
    body: "Spot quiet rows or sluggish colonies early so crews can shift hive stands or reinforce weak boxes in time.",
  },
  {
    icon: History,
    title: "Full-season archive",
    body: "Keep a timestamped log of colony performance and flight density to review against fruit set and harvest grade.",
  },
  {
    icon: GitCompare,
    title: "Block-to-block benchmarks",
    body: "Compare foraging momentum and local conditions across neighboring blocks or crop varieties to see what drives stronger set.",
  },
] as const;

const KEY_DATAPOINTS = [
  { value: "184+", label: "Managed Hives" },
  { value: "105+", label: "Acres Pollinated" },
  { value: "2,000+", label: "Daily Datapoints" },
  { value: "9–18%", label: "Observed Yield Lift" },
  { value: "23", label: "Apisense Field Units" },
] as const;

const USP_POINTS = [
  {
    title: "Pay for proven strength, not empty boxes",
    body: "We measure frames-per-acre and live brood vitals inside every hive — and swap out weak colonies before bloom slips.",
  },
  {
    title: "Four live signals in one simple view",
    body: "In-hive health, canopy bee traffic, satellite bloom maps, and hourly weather come together so you never guess why activity changed.",
  },
  {
    title: "Proven on African bees & local crops",
    body: "Field-tested across Kenyan mango, citrus, maize, and horticulture orchards under real heat, wind, and seasonal pest pressure.",
  },
] as const;

const accentClasses: Record<string, { ring: string; chip: string; icon: string }> = {
  emerald: { ring: "hover:border-emerald-300", chip: "bg-emerald-500/10 text-emerald-700", icon: "bg-emerald-500/10 text-emerald-600" },
  amber: { ring: "hover:border-amber-300", chip: "bg-amber-500/10 text-amber-700", icon: "bg-amber-500/10 text-amber-600" },
  violet: { ring: "hover:border-violet-300", chip: "bg-violet-500/10 text-violet-700", icon: "bg-violet-500/10 text-violet-600" },
};

export const PollinationIntelligenceSection = ({ variant = "in_hive" }: Props) => {
  const [signal, setSignal] = useState<string>(variant === "in_hive" ? "hive" : "field");
  const active = SIGNALS.find((s) => s.id === signal) ?? SIGNALS[0];

  return (
    <section id="pollination-intelligence" className="relative overflow-hidden bg-[#FBFAF6] border-y border-neutral-200/70">
      {/* ── Intro / Blind Spot vs Method ── */}
      <div className="container mx-auto px-4 max-w-6xl pt-28 pb-20">
        <div className="text-center max-w-3xl mx-auto">
          <Badge className="bg-beeyield-green/10 text-beeyield-green border-none mb-6 px-5 py-2 font-semibold text-[10px] rounded-full uppercase tracking-wider">
            In-Hive Pollination Architecture
          </Badge>
          <h2 className="text-3xl lg:text-5xl font-bold tracking-tight text-neutral-900 mb-6">
            Bringing bloom activity into <span className="text-beeyield-green">clear view</span>
          </h2>
          <p className="text-lg text-muted-foreground leading-relaxed">
            BeeYield unites internal hive vital signs with canopy flight tracking, orbital crop imagery, and hourly
            local weather — turning an invisible flowering period into measurable field data from day one to petal fall.
          </p>
        </div>

        <div className="mt-14 grid md:grid-cols-2 gap-6">
          <motion.div
            initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }}
            className="p-8 rounded-3xl bg-white border border-neutral-200/80"
          >
            <div className="text-[10px] uppercase tracking-wider font-bold text-rose-500 mb-3">The issue</div>
            <h3 className="text-xl font-bold text-neutral-900 mb-3">Hive counts alone never prove crop coverage.</h3>
            <p className="text-sm text-neutral-600 leading-relaxed">
              Dropping wooden boxes at the edge of an orchard does not tell you if colonies are strong inside, if bees
              are reaching every block, or if blossom traffic is enough for good fruit set.
            </p>
          </motion.div>
          <motion.div
            initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: 0.1 }}
            className="p-8 rounded-3xl bg-emerald-50 text-neutral-900 border border-emerald-200"
          >
            <div className="text-[10px] uppercase tracking-wider font-bold text-emerald-700 mb-3">The solution</div>
            <h3 className="text-xl font-bold mb-3">Live visibility while flowers are still open.</h3>
            <p className="text-sm text-neutral-700 leading-relaxed">
              {variant === "in_hive"
                ? "BeeYield pairs in-hive sensors with canopy flight monitors, satellite bloom imagery, and local weather so you can spot weak hives or quiet rows and act before bloom ends."
                : "Canopy acoustic stations track active flower visits while in-hive units verify colony readiness — letting growers act while blossoms are still receptive."}
            </p>
          </motion.div>
        </div>

        {/* ── Key Datapoints Strip ── */}
        <div className="mt-6 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {KEY_DATAPOINTS.map((stat) => (
            <div
              key={stat.label}
              className="rounded-2xl bg-white border border-neutral-200/80 px-5 py-4 text-center shadow-xs"
            >
              <div className="text-2xl sm:text-3xl font-black text-beeyield-green tracking-tight">{stat.value}</div>
              <div className="text-[11px] font-semibold text-neutral-500 mt-1">{stat.label}</div>
            </div>
          ))}
        </div>

        {/* ── USP + Apisense Partnership Row ── */}
        <div className="mt-6 grid lg:grid-cols-[1.25fr_1fr] gap-6">
          <div className="p-7 sm:p-8 rounded-3xl bg-white border border-neutral-200/80">
            <div className="inline-flex items-center gap-2 text-[10px] uppercase tracking-wider font-bold text-beeyield-green mb-3">
              <ShieldCheck className="w-4 h-4" /> Why BeeYield (USP)
            </div>
            <h3 className="text-xl font-bold text-neutral-900 mb-4">Built for accountability, not guesswork.</h3>
            <ul className="space-y-3">
              {USP_POINTS.map((u) => (
                <li key={u.title} className="flex items-start gap-2.5 text-sm text-neutral-600 leading-relaxed">
                  <CheckCircle2 className="w-4 h-4 text-beeyield-green mt-1 shrink-0" />
                  <span>
                    <strong className="text-neutral-900 font-semibold">{u.title}:</strong> {u.body}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className="p-7 sm:p-8 rounded-3xl bg-gradient-to-br from-amber-50/80 via-white to-emerald-50/70 border border-amber-200/80 flex flex-col justify-between gap-5">
            <div>
              <div className="flex items-center justify-between gap-3 mb-4">
                <span className="inline-flex items-center gap-1.5 text-[10px] uppercase tracking-wider font-bold text-amber-800 bg-amber-100 px-3 py-1 rounded-full">
                  <Handshake className="w-3.5 h-3.5" /> Official Technology Partner
                </span>
                <div className="h-11 w-11 rounded-xl bg-white border border-neutral-200/80 p-1.5 flex items-center justify-center shadow-xs">
                  <img src="/partners/apisense.png" alt="Apisense logo" loading="lazy" className="h-full w-full object-contain" />
                </div>
              </div>
              <h3 className="text-xl font-bold text-neutral-900 mb-2">BeeYield × Apisense (Poland)</h3>
              <p className="text-sm text-neutral-600 leading-relaxed">
                As an official <strong>2026 Apisense Global Field Partner</strong>, BeeYield deploys Apisense in-hive
                sensing alongside our Kenyan apiaries and grower dashboard — combining biological colony health with
                measurable orchard pollination.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-amber-200/60 text-xs">
              <span className="font-semibold text-neutral-700">20 in-hive · 1 in-land · 2 weight scales live</span>
              <Link
                to="/blogs/beeyield-x-apisense-partnership-20-devices-live-in-field"
                className="inline-flex items-center gap-1 font-bold text-beeyield-green hover:underline"
              >
                Read Partnership Dispatch <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        </div>

        {/* ── Field photo mosaic ── */}
        <div className="mt-6 grid grid-cols-2 md:grid-cols-4 md:grid-rows-2 gap-4 md:h-[440px]">
          {MOSAIC.map((p, i) => (
            <motion.figure
              key={p.src}
              initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.07 }}
              className={`group relative overflow-hidden rounded-3xl bg-neutral-200 ${p.big ? "col-span-2 md:row-span-2 aspect-[4/3] md:aspect-auto" : "aspect-square md:aspect-auto"}`}
            >
              <img
                src={p.src}
                alt={p.caption}
                loading="lazy"
                className="absolute inset-0 w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-neutral-950/80 via-neutral-950/10 to-transparent" />
              <figcaption className="absolute bottom-0 left-0 right-0 p-4 sm:p-5">
                <span className="inline-block mb-2 px-2.5 py-1 rounded-full bg-beeyield-green text-neutral-950 text-[9px] font-bold uppercase tracking-wider">{p.tag}</span>
                <p className={`text-white font-semibold leading-snug ${p.big ? "text-base sm:text-lg" : "text-xs sm:text-sm"}`}>{p.caption}</p>
              </figcaption>
            </motion.figure>
          ))}
        </div>
        <p className="text-[11px] text-neutral-400 mt-3 text-center">Real photos from BeeYield apiaries and deployments in Kenya.</p>
      </div>

      {/* ── Three tiers ── */}
      <div className="container mx-auto px-4 max-w-6xl pb-24">
        <div className="text-center max-w-2xl mx-auto mb-12">
          <h3 className="text-2xl lg:text-4xl font-bold tracking-tight text-neutral-900 mb-4">
            Three tiers linking hive strength to harvest potential
          </h3>
          <p className="text-muted-foreground">
            Two telemetry tiers operate across Kenyan orchards today; the third is under active calibration with partner growers and researchers.
          </p>
        </div>

        <div className="grid lg:grid-cols-3 gap-6">
          {TIERS.map((l, i) => {
            const a = accentClasses[l.accent];
            return (
              <motion.div
                key={l.tag}
                initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.1 }}
                className={`group relative p-8 pt-0 rounded-[2rem] bg-white border overflow-hidden ${l.status === "rnd" ? "border-dashed border-violet-200" : "border-neutral-200/80"} ${a.ring} hover:shadow-xl transition-all flex flex-col`}
              >
                <div className="relative -mx-8 mb-6 h-44 overflow-hidden">
                  <img
                    src={l.image}
                    alt={l.imageAlt}
                    loading="lazy"
                    className={`w-full h-full object-cover transition-transform duration-700 group-hover:scale-105 ${l.status === "rnd" ? "saturate-[0.6]" : ""}`}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-white via-white/0 to-transparent" />
                </div>
                <div className="flex items-center justify-between mb-6">
                  <div className={`w-12 h-12 rounded-2xl flex items-center justify-center ${a.icon}`}>
                    <l.icon className="w-6 h-6" />
                  </div>
                  {l.status === "live" ? (
                    <span className="flex items-center gap-1.5 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" /> Active in field
                    </span>
                  ) : (
                    <span className="flex items-center gap-1.5 text-[10px] font-bold text-violet-700 bg-violet-50 px-2.5 py-1 rounded-full">
                      <FlaskConical className="w-3 h-3" /> Calibrating
                    </span>
                  )}
                </div>
                <span className={`self-start text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded ${a.chip} mb-3`}>{l.tag}</span>
                <h4 className="text-xl font-bold text-neutral-900 mb-2 tracking-tight">{l.title}</h4>
                <p className="text-sm font-medium text-neutral-700 mb-5">{l.lead}</p>
                <ul className="space-y-2 mb-6">
                  {l.questions.map((q) => (
                    <li key={q} className="flex gap-2 text-sm text-neutral-500">
                      <span className="text-neutral-300 mt-0.5">?</span>{q}
                    </li>
                  ))}
                </ul>
                <p className="mt-auto text-xs text-neutral-500 leading-relaxed pt-5 border-t border-neutral-100">{l.body}</p>
              </motion.div>
            );
          })}
        </div>
        <p className="text-[11px] text-neutral-400 mt-4 text-center">
          *Tier 3 harvest modeling is actively being calibrated and field-tested with partner farms and research institutions.
        </p>
      </div>

      {/* ── Four Data Streams Tabs ── */}
      <div className="bg-white border-y border-neutral-200/70">
        <div className="container mx-auto px-4 max-w-6xl py-24">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <h3 className="text-2xl lg:text-4xl font-bold tracking-tight text-neutral-900 mb-4">Four data streams read together</h3>
            <p className="text-muted-foreground">Colony internals, canopy movement, orbital crop tracking, and local weather unified in one view.</p>
          </div>

          <div className="grid lg:grid-cols-[320px_1fr] gap-8">
            <div className="grid grid-cols-2 lg:grid-cols-1 gap-3" role="tablist" aria-label="Pollination data streams">
              {SIGNALS.map((s) => {
                const on = s.id === signal;
                return (
                  <button
                    key={s.id}
                    id={`pi-signal-${s.id}`}
                    role="tab"
                    aria-selected={on}
                    onClick={() => setSignal(s.id)}
                    className={`text-left p-4 rounded-2xl border transition-all flex items-center gap-3 ${on ? "bg-neutral-950 border-neutral-950 text-white shadow-lg" : "bg-neutral-50 border-neutral-100 hover:border-neutral-300"}`}
                  >
                    <div className={`w-10 h-10 shrink-0 rounded-xl flex items-center justify-center ${on ? "bg-beeyield-green text-neutral-950" : "bg-white text-beeyield-green border border-neutral-100"}`}>
                      <s.icon className="w-5 h-5" />
                    </div>
                    <div>
                      <div className={`text-[10px] uppercase tracking-wider font-bold ${on ? "text-emerald-300" : "text-neutral-400"}`}>{s.where}</div>
                      <div className="text-sm font-bold">{s.title}</div>
                    </div>
                  </button>
                );
              })}
            </div>

            <AnimatePresence mode="wait">
              <motion.div
                key={active.id}
                initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} transition={{ duration: 0.3 }}
                className="p-8 sm:p-10 rounded-[2rem] bg-gradient-to-br from-neutral-50 to-emerald-50/40 border border-neutral-100"
                role="tabpanel"
              >
                <div className="grid xl:grid-cols-[1fr_260px] gap-8 items-start mb-8">
                  <div>
                    <Badge className="bg-beeyield-green/10 text-beeyield-green border-none mb-4 text-[10px]">{active.where}</Badge>
                    <h4 className="text-2xl lg:text-3xl font-bold text-neutral-900 tracking-tight mb-4">{active.title}</h4>
                    <p className="text-neutral-600 leading-relaxed max-w-2xl">{active.body}</p>
                  </div>
                  <figure className="relative rounded-2xl overflow-hidden aspect-[4/3] xl:aspect-[4/5] shadow-lg ring-1 ring-black/5">
                    <img src={active.image} alt={active.caption} loading="lazy" className="absolute inset-0 w-full h-full object-cover" />
                    <div className="absolute inset-0 bg-gradient-to-t from-neutral-950/75 to-transparent" />
                    <figcaption className="absolute bottom-0 p-3 text-[11px] font-medium text-white leading-snug">{active.caption}</figcaption>
                  </figure>
                </div>
                <div className="grid grid-cols-3 gap-4">
                  {(active.metrics as ReadonlyArray<readonly [string, string]>).map(([k, v]) => (
                    <div key={k} className="p-4 rounded-2xl bg-white border border-neutral-100">
                      <div className="text-sm font-bold text-neutral-900">{k}</div>
                      <div className="text-xs text-neutral-500">{v}</div>
                    </div>
                  ))}
                </div>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </div>

      {/* ── Spatial Coverage Pipeline & Orchard Capabilities ── */}
      <div className="container mx-auto px-4 max-w-6xl py-24">
        <div className="text-center max-w-3xl mx-auto mb-12">
          <Badge className="bg-amber-500/10 text-amber-700 border-amber-200 mb-4 px-4 py-1.5 font-semibold text-[10px] uppercase tracking-wider rounded-full">
            From Hive Telemetry to Field Decisions
          </Badge>
          <h3 className="text-2xl lg:text-4xl font-bold tracking-tight text-neutral-900 mb-4">
            Turning colony &amp; canopy readings into orchard-wide coverage
          </h3>
          <p className="text-muted-foreground leading-relaxed">
            Every instrumented hive and field station contributes a local data point. Combined across your farm, those
            readings form a living spatial picture — showing where colonies are working hardest, where coverage thins
            out, and where quick adjustments will pay off before bloom ends.
          </p>
        </div>

        {/* Compact 4-stage flow */}
        <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3 mb-14">
          {PIPELINE_STEPS.map((item, idx) => (
            <div key={item.step} className="flex items-center gap-2 sm:gap-3">
              <div className="flex items-center gap-2.5 px-4 py-2.5 rounded-2xl bg-white border border-neutral-200/80 shadow-sm">
                <span className="text-[10px] font-black text-beeyield-green bg-beeyield-green/10 px-2 py-0.5 rounded-md">
                  {item.step}
                </span>
                <span className="text-xs sm:text-sm font-bold text-neutral-900">{item.label}</span>
              </div>
              {idx < PIPELINE_STEPS.length - 1 && (
                <ArrowRight className="w-4 h-4 text-neutral-400 shrink-0 hidden sm:block" />
              )}
            </div>
          ))}
        </div>

        {/* 6 operational capabilities */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {COVERAGE_CAPABILITIES.map((cap, i) => (
            <motion.div
              key={cap.title}
              initial={{ opacity: 0, y: 14 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.06 }}
              className="group p-7 rounded-3xl bg-white border border-neutral-200/80 hover:border-beeyield-green/35 hover:shadow-lg transition-all"
            >
              <div className="w-11 h-11 rounded-2xl bg-beeyield-green/10 text-beeyield-green flex items-center justify-center mb-5 group-hover:bg-beeyield-green group-hover:text-white transition-colors">
                <cap.icon className="w-5 h-5" />
              </div>
              <h4 className="font-bold text-neutral-900 mb-2">{cap.title}</h4>
              <p className="text-sm text-neutral-500 leading-relaxed">{cap.body}</p>
            </motion.div>
          ))}
        </div>
      </div>

    </section>
  );
};

export default PollinationIntelligenceSection;

