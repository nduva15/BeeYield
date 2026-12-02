import { useState } from "react";
import { motion } from "framer-motion";
import { Badge } from "@/components/ui/badge";

type Shot = { image: string; title: string; caption: string };

const SHOTS: Record<"home" | "inhive" | "inland", Shot[]> = {
  inhive: [
    { image: "/images/dashboard/dashboard-hive-telemetry.png", title: "Hive Telemetry", caption: "Brood temperature, humidity, hive weight and sound for every colony." },
    { image: "/images/dashboard/dashboard-hive-directory.png", title: "Colony Directory", caption: "Every hive, its frames, inspections and harvests in one list." },
    { image: "/images/dashboard/dashboard-beeyield-ai.png", title: "Ceba AI", caption: "Plain answers on colony health and disease risk." },
  ],
  inland: [
    { image: "/images/beehub/screenshot-coverage-area.png", title: "Coverage Area", caption: "Where your bees are working across the farm." },
    { image: "/images/beehub/screenshot-flight-area.png", title: "Flight Area", caption: "Foraging range around each drop point." },
    { image: "/images/dashboard/dashboard-microclimate-forecast.png", title: "Microclimate Forecast", caption: "Hourly weather and 5-day bee flight windows." },
  ],
  home: [
    { image: "/images/dashboard/dashboard-hive-telemetry.png", title: "In-Hive", caption: "Live colony vitals for every hive." },
    { image: "/images/beehub/screenshot-coverage-area.png", title: "In-Land", caption: "Bee activity and coverage across your crop." },
    { image: "/images/dashboard/dashboard-microclimate-forecast.png", title: "Forecast", caption: "Hourly weather and bee flight windows." },
    { image: "/images/dashboard/dashboard-beeyield-ai.png", title: "Ceba AI", caption: "Plain answers on colony health." },
  ],
};

interface Props {
  variant: "home" | "inhive" | "inland";
  title?: string;
  intro?: string;
}

/** BeeYield Dashboard screenshots with a simple tab switcher. */
export const DashboardScreenshots = ({
  variant,
  title = "The BeeYield Dashboard",
  intro = "Everything growers and beekeepers need, in one place.",
}: Props) => {
  const shots = SHOTS[variant];
  const [active, setActive] = useState(0);
  const current = shots[active];

  return (
    <section className="py-24 bg-[#FAFAF8] border-y border-neutral-200/60">
      <div className="container mx-auto px-4 max-w-6xl">
        <div className="text-center max-w-3xl mx-auto mb-10">
          <Badge className="bg-beeyield-green/10 text-beeyield-green border-none mb-5 px-5 py-2 font-semibold text-[10px] uppercase tracking-wider rounded-full">
            Live Platform
          </Badge>
          <h2 className="text-3xl lg:text-5xl font-bold tracking-tight text-neutral-900 mb-4">{title}</h2>
          <p className="text-lg text-muted-foreground leading-relaxed">{intro}</p>
        </div>

        <div className="flex flex-wrap justify-center gap-2 mb-8" role="tablist">
          {shots.map((s, i) => (
            <button
              key={s.title}
              role="tab"
              aria-selected={i === active}
              onClick={() => setActive(i)}
              className={`px-4 py-2 rounded-full text-xs font-bold transition-all ${
                i === active ? "bg-beeyield-green text-white shadow" : "bg-white text-neutral-600 border border-neutral-200 hover:border-beeyield-green/40"
              }`}
            >
              {s.title}
            </button>
          ))}
        </div>

        <motion.div
          key={current.image}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          className="rounded-[2rem] overflow-hidden shadow-[0_32px_64px_rgba(0,0,0,0.12)] border border-neutral-200/90 bg-white max-w-5xl mx-auto"
        >
          <div className="px-4 py-2.5 bg-neutral-100/80 border-b border-neutral-200/70 flex items-center gap-3">
            <div className="flex items-center gap-1.5">
              <div className="w-2.5 h-2.5 rounded-full bg-beeyield-orange/80" />
              <div className="w-2.5 h-2.5 rounded-full bg-amber-400/80" />
              <div className="w-2.5 h-2.5 rounded-full bg-emerald-400/80" />
            </div>
            <span className="text-[11px] font-mono text-neutral-500">app.beeyield.com</span>
          </div>
          <img src={current.image} alt={`BeeYield Dashboard - ${current.title}`} loading="lazy" className="w-full h-auto object-contain bg-[#FAF9F5]" />
        </motion.div>
        <p className="text-center text-sm text-neutral-600 mt-5">{current.caption}</p>
      </div>
    </section>
  );
};

export default DashboardScreenshots;
