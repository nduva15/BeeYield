import { Badge } from "@/components/ui/badge";
import { ThreePhotoSlideshow, type SlideItem } from "@/components/ThreePhotoSlideshow";

export type MediaShowcaseVariant = "in_land" | "in_hive" | "colony_health";

interface Deck {
  badge: string;
  title: string;
  subtitle: string;
  slides: SlideItem[];
}

interface VariantConfig {
  eyebrow: string;
  heading: string;
  highlight: string;
  intro: string;
  decks: Deck[];
}

const CONFIGS: Record<MediaShowcaseVariant, VariantConfig> = {
  in_land: {
    eyebrow: "Real Field Media · IoT Devices & Makueni Farms",
    heading: "Deployed IoT Hardware &",
    highlight: "Monitored Farms",
    intro:
      "Authentic field photos from Makueni County showing our solar LTE gateways, under-hive load-cell scales, hive antenna stations, and the mango, citrus, and maize farms they support.",
    decks: [
      {
        badge: "Solar Gateways",
        title: "Field LTE Gateways",
        subtitle: "Off-grid solar telemetry hubs",
        slides: [
          {
            image: "/images/pollination/gateway-solar-node.png",
            title: "Autonomous Solar LTE Gateway",
            subtitle: "Dual high-gain antennas with integrated solar panel",
            badge: "Solar Hub",
            description: "Relays continuous telemetry from field hives to BeeYield Cloud with zero grid power.",
          },
          {
            image: "/images/pollination/beeyield-apisense-gateway-field.png",
            title: "Roof-Mounted Hive Gateway",
            subtitle: "Weatherproof solar transceiver on orchard hive stand",
            badge: "Live Deployment",
            description: "Installed directly on hive roofs in Makueni orchards to stream live microclimate and foraging telemetry.",
          },
          {
            image: "/images/story/deployed-hive-antenna-1.png",
            title: "Orchard Telemetry Station",
            subtitle: "Pole-mounted hive stand with solar antenna array",
            badge: "Field Validated",
            description: "Elevated anti-termite stand supporting autonomous telemetry across orchard boundaries.",
          },
        ],
      },
      {
        badge: "Scales & IoT Devices",
        title: "Hive Scales & Stations",
        subtitle: "Continuous weight & acoustic hardware",
        slides: [
          {
            image: "/images/pollination/hive-scale-loadcell.png",
            title: "Under-Hive Electronic Scale",
            subtitle: "Aluminium load-cell bar beneath wooden hive floor",
            badge: "0.1 kg Precision",
            description: "Measures daily nectar flow gains, colony biomass, and sudden swarm departures around the clock.",
          },
          {
            image: "/images/story/deployed-hive-antenna-2.png",
            title: "Field Edge Hive Station",
            subtitle: "Solar telemetry unit positioned at crop border",
            badge: "In-Land IoT Device",
            description: "Tracks pollinator foraging density and local weather right where hives meet flowering blocks.",
          },
          {
            image: "/images/story/bee-colony-device-wide.jpg",
            title: "Active Colony IoT Device",
            subtitle: "In-hive telemetry hardware beside active bee cluster",
            badge: "Zero Disturbance",
            description: "Monitors colony strength alongside in-land field conditions throughout the bloom window.",
          },
        ],
      },
      {
        badge: "Orchard Farms",
        title: "Mango & Citrus Farms",
        subtitle: "Makueni County commercial orchards",
        slides: [
          {
            image: "/images/pollination/mango-orange-farm-wide.jpg",
            title: "Mixed Mango & Citrus Farm",
            subtitle: "Flowering orchard blocks in Makueni County",
            badge: "Makueni Farm",
            description: "Intercropped mango and citrus trees monitored through peak bloom for consistent fruit set.",
          },
          {
            image: "/images/pollination/citrus-orchard-structured-rows.jpg",
            title: "Structured Citrus Orchard",
            subtitle: "Commercial citrus rows framed by native baobab",
            badge: "Citrus Rows",
            description: "High-density citrus rows serviced by sensor-tracked hives during white-blossom opening.",
          },
          {
            image: "/images/pollination/mango-orchard-pink-panicles.png",
            title: "Mango Blossom Panicles",
            subtitle: "Dense pink mango panicles at peak pollination stage",
            badge: "Peak Bloom",
            description: "Timed hive placement aligns peak colony foraging directly with open mango flower panicles.",
          },
        ],
      },
      {
        badge: "Field Crops",
        title: "Maize & Irrigated Plots",
        subtitle: "Active agricultural blocks",
        slides: [
          {
            image: "/images/pollination/maize-field-panorama-mountain.png",
            title: "Tasseling Maize Field",
            subtitle: "Expansive Makueni maize block in pollen shed",
            badge: "Maize Block",
            description: "Wide-scale field plots monitored for wind, humidity, and safe bee flight windows.",
          },
          {
            image: "/images/pollination/citrus-grove-drip-irrigation.jpg",
            title: "Drip-Irrigated Citrus & Greens",
            subtitle: "Precision drip lines alongside vegetable intercrops",
            badge: "Irrigated Farm",
            description: "Irrigated citrus and vegetable rows supported by continuous local microclimate tracking.",
          },
          {
            image: "/images/pollination/orange-heavy-fruiting-branches.jpg",
            title: "Heavy Citrus Fruit Set",
            subtitle: "Developing oranges following verified bloom pollination",
            badge: "Fruit Set",
            description: "Dense citrus fruiting achieved through monitored colony strength during critical bloom days.",
          },
        ],
      },
    ],
  },

  in_hive: {
    eyebrow: "Real Field Media · In-Hive Sensors & Pollinated Farms",
    heading: "In-Hive IoT Devices &",
    highlight: "Orchard Farms",
    intro:
      "Real photos from our Kenyan deployments showing ApiSense in-hive sensors, continuous hive scales, solar gateways, and the flowering Makueni farms they pollinate.",
    decks: [
      {
        badge: "In-Hive Sensors",
        title: "ApiSense Bio-Sensors",
        subtitle: "Inside live African honeybee colonies",
        slides: [
          {
            image: "/images/diseases/hive-inspection-1.png",
            title: "Vertical In-Hive IoT Device",
            subtitle: "ApiSense VitalSensor mounted between brood frames",
            badge: "Active IoT Device",
            description: "Measures brood-nest temperature, humidity, air chemistry, and colony acoustics non-invasively.",
          },
          {
            image: "/images/story/apisense-bees-closeup-2.png",
            title: "Worker Bee on Sensor Housing",
            subtitle: "Direct colony contact with zero rejection",
            badge: "Biocompatible",
            description: "Bees walk naturally across the sensor casing while it logs continuous colony vitality metrics.",
          },
          {
            image: "/images/story/apisense-bees-cluster-1.png",
            title: "Dense Cluster Around IoT Device",
            subtitle: "Active colony surrounding in-hive hardware",
            badge: "Live Colony",
            description: "Confirms complete colony acceptance inside working pollination hives.",
          },
        ],
      },
      {
        badge: "Scales & Frames",
        title: "Scales & Frame Strength",
        subtitle: "Verified frames-per-acre telemetry",
        slides: [
          {
            image: "/images/pollination/hive-scale-loadcell.png",
            title: "Under-Hive Load-Cell Scale",
            subtitle: "Continuous colony biomass & nectar flow weighing",
            badge: "Weight Telemetry",
            description: "Tracks daily honey accumulation, foraging returns, and sudden swarm weight drops.",
          },
          {
            image: "/images/diseases/hive-comb-inspection-8.png",
            title: "Multi-Frame Colony Density",
            subtitle: "Top-down frame strength verification",
            badge: "Frames / Acre",
            description: "Confirms high frame coverage before hives are certified for commercial orchard deployment.",
          },
          {
            image: "/images/story/bee-colony-device-wide.jpg",
            title: "Wide In-Hive Sensor View",
            subtitle: "Thriving brood cluster beside the in-hive IoT device",
            badge: "Strong Colony",
            description: "Real field verification of colony vigor paired with continuous sensor diagnostics.",
          },
        ],
      },
      {
        badge: "Field Gateways",
        title: "Solar LTE Connectivity",
        subtitle: "Off-grid cloud telemetry",
        slides: [
          {
            image: "/images/pollination/gateway-solar-node.png",
            title: "Solar LTE Gateway Device",
            subtitle: "Dual cellular antennas with solar harvest panel",
            badge: "Solar Hub",
            description: "Links in-hive sensors across the orchard directly to the BeeYield Dashboard.",
          },
          {
            image: "/images/pollination/beeyield-apisense-gateway-field.png",
            title: "Deployed Orchard Gateway",
            subtitle: "Mounted above commercial wooden hive stand",
            badge: "24/7 Uplink",
            description: "Delivers continuous updates from remote Makueni orchards without local Wi-Fi.",
          },
          {
            image: "/images/story/deployed-hive-antenna-2.png",
            title: "Orchard Perimeter IoT Device",
            subtitle: "Weatherproof transmission hardware on hive stand",
            badge: "Field Proven",
            description: "Built to withstand East African heat, dust, and seasonal rains.",
          },
        ],
      },
      {
        badge: "Pollinated Farms",
        title: "Makueni Orchard Farms",
        subtitle: "Mango, citrus & irrigated crops",
        slides: [
          {
            image: "/images/pollination/mango-orange-farm-wide.jpg",
            title: "Mango & Citrus Orchard",
            subtitle: "Commercial fruit blocks in Makueni County",
            badge: "Orchard Site",
            description: "Strong sensor-verified colonies positioned directly beside flowering fruit blocks.",
          },
          {
            image: "/images/pollination/orange-heavy-fruiting-branches.jpg",
            title: "Citrus Fruiting Canopy",
            subtitle: "Uniform citrus fruit set across orchard rows",
            badge: "Yield Result",
            description: "Consistent pollination coverage translates into fuller, more uniform fruit development.",
          },
          {
            image: "/images/pollination/citrus-orchard-structured-rows.jpg",
            title: "Commercial Citrus Rows",
            subtitle: "Structured orchard blocks in full production",
            badge: "Makueni County",
            description: "Mapped drop-points ensure even pollinator reach across every acre.",
          },
        ],
      },
    ],
  },

  colony_health: {
    eyebrow: "Real Field Media · Disease Sensors & Monitored Farms",
    heading: "In-Hive Health Hardware &",
    highlight: "Protected Farms",
    intro:
      "Real photos from BeeYield's Makueni field deployments showing Apisense VitalSensor IoT devices, comb screening, solar gateways, under-hive scales, and the farms powered by healthy colonies.",
    decks: [
      {
        badge: "VitalSensor",
        title: "In-Hive IoT Devices",
        subtitle: "Real ApiSense units inside live hives",
        slides: [
          {
            image: "/images/diseases/hive-inspection-1.png",
            title: "In-Hive VitalSensor Deployment",
            subtitle: "In-hive IoT device placed between wooden brood frames",
            badge: "Early Detection",
            description: "Continuously samples pheromone-related gases, thermal stability, and colony acoustics.",
          },
          {
            image: "/images/diseases/hive-inspection-2.png",
            title: "Live Colony & IoT Device",
            subtitle: "Active worker cluster surrounding VitalSensor",
            badge: "Zero Disturbance",
            description: "Monitors internal colony condition around the clock without unsealing the brood nest.",
          },
          {
            image: "/images/story/bee-colony-device-wide.jpg",
            title: "Colony Cluster & IoT Device",
            subtitle: "Wide view of active African honeybees beside sensor",
            badge: "Field Validated",
            description: "Continuous biological signal capture in real Kenyan tropical conditions.",
          },
        ],
      },
      {
        badge: "Brood Screening",
        title: "Comb & Pathogen Audits",
        subtitle: "Early foulbrood, Nosema & Varroa checks",
        slides: [
          {
            image: "/images/diseases/hive-comb-inspection-6.png",
            title: "Acoustic & Thermal Audit",
            subtitle: "In-hive sensor alongside drawn brood comb",
            badge: "Acoustic AI",
            description: "Detects abnormal colony soundscapes and brood temperature shifts days before visible decline.",
          },
          {
            image: "/images/diseases/hive-comb-inspection-7.png",
            title: "Frame Inspection & Notes",
            subtitle: "Brood comb visual screening paired with Ceba AI",
            badge: "Comb Health",
            description: "Comb inspection photos combine with VitalSensor telemetry for early disease verification.",
          },
          {
            image: "/images/diseases/hive-inspection-3.png",
            title: "Brood Nest Stability Check",
            subtitle: "Continuous thermal & VOC monitoring in the brood box",
            badge: "Biosecurity",
            description: "Flags early brood anomalies so keepers can isolate and treat affected hives first.",
          },
        ],
      },
      {
        badge: "Field Hardware",
        title: "Gateways & Hive Scales",
        subtitle: "24/7 off-grid telemetry stack",
        slides: [
          {
            image: "/images/diseases/gateway-solar-node.png",
            title: "Solar IoT Gateway",
            subtitle: "Dual-antenna LTE hub with solar panel",
            badge: "Solar Hub",
            description: "Streams real-time alerts from monitored apiaries straight to Ceba AI.",
          },
          {
            image: "/images/diseases/hive-scale-loadcell.png",
            title: "Under-Hive Load-Cell Scale",
            subtitle: "Aluminium weighing bar under wooden hive floor",
            badge: "Weight Alerts",
            description: "Detects sudden biomass drops from swarming, robbing, or colony collapse immediately.",
          },
          {
            image: "/images/story/deployed-hive-antenna-1.png",
            title: "Active Apiary IoT Device",
            subtitle: "Solar antenna module mounted on hive lid",
            badge: "24/7 Uplink",
            description: "Keeps remote Kenyan hives online across seasonal weather changes.",
          },
        ],
      },
      {
        badge: "Protected Farms",
        title: "Makueni Farms Served",
        subtitle: "Healthy bees powering stronger harvests",
        slides: [
          {
            image: "/images/pollination/mango-orange-farm-wide.jpg",
            title: "Makueni Mango & Citrus Farm",
            subtitle: "Flowering orchard blocks served by screened colonies",
            badge: "Mango & Citrus",
            description: "Only healthy, disease-screened colonies are deployed to partner orchards during bloom.",
          },
          {
            image: "/images/pollination/citrus-orchard-structured-rows.jpg",
            title: "Structured Citrus Rows",
            subtitle: "Commercial citrus farm in Makueni County",
            badge: "Citrus Farm",
            description: "Healthy hives sustain steady morning foraging across every row of blossoms.",
          },
          {
            image: "/images/pollination/maize-field-panorama-mountain.png",
            title: "Makueni Agricultural Corridor",
            subtitle: "Wide crop landscape monitored alongside apiaries",
            badge: "Makueni County",
            description: "Satellite weather and environmental risk maps protect both colonies and crops.",
          },
        ],
      },
    ],
  },
};

export const IoTAndFarmsMediaShowcase = ({ variant }: { variant: MediaShowcaseVariant }) => {
  const cfg = CONFIGS[variant];

  return (
    <section className="py-24 bg-[#FAFAF8] text-neutral-900 border-y border-neutral-200/80 relative overflow-hidden">
      <div className="container mx-auto px-4 relative z-10">
        <div className="text-center mb-14 max-w-3xl mx-auto">
          <Badge className="bg-beeyield-green/10 text-beeyield-green border-none mb-4 px-5 py-2 font-semibold text-[10px] uppercase tracking-wider rounded-full">
            {cfg.eyebrow}
          </Badge>
          <h2 className="text-3xl lg:text-5xl font-bold tracking-tight mb-4 text-neutral-900">
            {cfg.heading} <span className="text-beeyield-green">{cfg.highlight}</span>
          </h2>
          <div className="h-1 w-20 bg-beeyield-green mx-auto mb-5 rounded-full" />
          <p className="text-neutral-600 text-base leading-relaxed">{cfg.intro}</p>
        </div>

        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6 max-w-7xl mx-auto">
          {cfg.decks.map((deck) => (
            <ThreePhotoSlideshow
              key={deck.title}
              slides={deck.slides}
              badge={deck.badge}
              title={deck.title}
              subtitle={deck.subtitle}
              dark={false}
            />
          ))}
        </div>
      </div>
    </section>
  );
};

export default IoTAndFarmsMediaShowcase;
