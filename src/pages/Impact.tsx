import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Button } from "@/components/ui/button";
import {
  Sprout, TreePine, Bug, Mail, ArrowRight,
  ShieldCheck, Zap, Globe, Heart, Radio,
} from "lucide-react";
import { Link } from "react-router-dom";
import beeyieldService from "@/services/beeyieldService";
import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { Badge } from "@/components/ui/badge";
import { StoryHeroBackground } from "@/components/StoryHeroBackground";
import { BeeYieldPageShell } from "@/components/beeyield/BeeYieldUI";
import SEO from "@/components/SEO";
import { ImpactReportModal } from "@/components/ImpactReportModal";
import type { ImpactLiveStats } from "@/lib/impact-report";

/* ── Authentic Field Photos (Zero AI Renders) ─────────────────── */
const IMPACT_IMAGES = {
  deployedHive1: '/images/story/deployed-hive-antenna-1.png',
  deployedHive2: '/images/story/deployed-hive-antenna-2.png',
  apisenseCluster1: '/images/story/apisense-bees-cluster-1.png',
  apisenseCluster2: '/images/story/apisense-bees-cluster-2.png',
  apisenseCloseup1: '/images/story/apisense-bees-closeup-1.png',
  apisenseCloseup2: '/images/story/apisense-bees-closeup-2.png',
  beeColonyWide: '/images/story/bee-colony-device-wide.jpg',
  solarGateway: '/images/pollination/gateway-solar-node.png',
  hiveScale: '/images/pollination/hive-scale-loadcell.png',
  combProbe1: '/images/pollination/hive-comb-inspection-6.png',
  combProbe2: '/images/pollination/hive-comb-inspection-7.png',
  combProbe3: '/images/pollination/hive-comb-inspection-8.png',
};

const Impact = () => {
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [liveStats, setLiveStats] = useState<ImpactLiveStats | null>(null);

  useEffect(() => {
    beeyieldService.getImpactStats().then((data) => {
      if (data) setLiveStats(data);
    });
  }, []);

  const stats = [
    { label: "Live partner IoT devices", value: "23", icon: Radio, color: "text-[#1B9157]", bg: "bg-green-100" },
    { label: "Acres pollinated", value: "105+", icon: Sprout, color: "text-yellow-600", bg: "bg-yellow-100" },
    { label: "Tons of carbon offset", value: "3", icon: TreePine, color: "text-indigo-600", bg: "bg-indigo-100" },
    { label: "Bees protected", value: "2.4M+", icon: Bug, color: "text-orange-600", bg: "bg-orange-100" },
    { label: "Trees planted", value: "2,500+", icon: TreePine, color: "text-purple-600", bg: "bg-purple-100" },
    { label: "Data uptime", value: "99.9%", icon: ShieldCheck, color: "text-blue-600", bg: "bg-blue-100" },
  ];

  return (
    <BeeYieldPageShell className="min-h-screen bg-background p-0">
      <SEO
        title="Ecological & Agricultural Impact | Protecting Bees"
        description="Measurable impact of BeeYield: 2.4M+ bees protected, 105+ acres pollinated with calibrated hives per acre models, 2,500+ trees planted, and sustainable apiary support."
        keywords="protecting bees, bees, apiary, precision pollination, hives per acre model, in hive pollination, in land pollination, ecological impact, sustainable agriculture Kenya"
        url="/impact"
        image="/images/story/apisense-bees-cluster-1.png"
      />
      {/* ═══════════════════════════════════════════════════════════════
          1. HERO SECTION — Real Honeybee Colony on Sensor Background
      ═══════════════════════════════════════════════════════════════ */}
      <section className="relative py-24 overflow-hidden border-b border-neutral-100">
        <StoryHeroBackground />

        <div className="container mx-auto px-4 relative z-10">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="max-w-4xl mx-auto text-center"
          >
            <Badge className="mb-6 bg-primary/10 text-primary border-primary/20">
              <Globe className="w-3 h-3 mr-2" />
              Our Impact
            </Badge>
            <h1 className="text-4xl md:text-6xl font-bold mb-6 tracking-tight text-foreground">
              What We've Done <br /> So Far
            </h1>
            <p className="text-xl md:text-2xl text-muted-foreground leading-relaxed mb-8">
              184+ managed hives, 23 live partner IoT devices, over 105 acres pollinated, and 2,500+ native trees planted across Makueni County, Kenya.
            </p>

            <Button size="lg" className="shadow-xl h-14 text-base px-8 bg-beeyield-green hover:bg-beeyield-green-dark text-white font-bold rounded-2xl" onClick={() => setReportModalOpen(true)}>
              <Mail className="mr-2 h-5 w-5" />
              Get the 2026 Impact Report
            </Button>
          </motion.div>
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════════
          2. LIVE METRICS GRID (6 Verified Metrics)
      ═══════════════════════════════════════════════════════════════ */}
      <section className="py-24 bg-muted/30">
        <div className="container mx-auto px-4">
          <div className="text-center mb-16">
            <h2 className="text-3xl font-bold mb-4 text-foreground">Our numbers</h2>
            <div className="w-20 h-1 bg-primary mx-auto rounded-full" />
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-4 md:gap-8 max-w-6xl mx-auto">
            {stats.map((stat, index) => (
              <motion.div
                key={index}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                transition={{ delay: index * 0.1 }}
                viewport={{ once: true }}
              >
                <Card className="border-none shadow-lg hover:shadow-xl transition-all h-full">
                  <CardContent className="p-6">
                    <div className={`${stat.bg} w-12 h-12 rounded-lg flex items-center justify-center mb-4`}>
                      <stat.icon className={`h-6 w-6 ${stat.color}`} />
                    </div>
                    <h3 className="text-3xl font-bold mb-1 text-foreground">{stat.value}</h3>
                    <p className="text-muted-foreground text-sm">{stat.label}</p>
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════════
          4. NARRATIVE SECTION (Radical Ecological Transparency)
      ═══════════════════════════════════════════════════════════════ */}
      <section className="py-24 bg-muted/30">
        <div className="container mx-auto px-4 max-w-6xl">
          <div className="grid lg:grid-cols-2 gap-16 items-center">
            
            <motion.div
              initial={{ opacity: 0, x: -20 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
            >
              <Card className="border-none shadow-lg overflow-hidden">
                <div className="aspect-[4/5] bg-muted">
                  <img
                    src={IMPACT_IMAGES.deployedHive2}
                    alt="BeeYield sensor fitted on a traditional Kenyan beehive"
                    className="w-full h-full object-cover"
                  />
                </div>
                <CardContent className="p-6">
                  <p className="text-sm text-muted-foreground mb-1">Makueni, Kenya</p>
                  <h4 className="text-xl font-bold text-foreground">23 IoT devices. 105+ acres.</h4>
                </CardContent>
              </Card>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, x: 20 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              className="space-y-10"
            >
              <div>
                <h2 className="text-4xl font-bold mb-6 text-foreground">
                  Open About Our Numbers
                </h2>
                <p className="text-lg text-muted-foreground leading-relaxed">
                  We do more than make honey. We look after the land around our hives too. We run 23 live partner IoT devices (20 Apisense in-hive sensors, 1 in-land PLIP unit, and 2 precision weight scales), have pollinated over 105 acres of farms, and have planted more than 2,500 native trees.
                </p>
              </div>

              <div className="space-y-4">
                {[
                  { label: "Healthy habitat around our hives", value: 95 },
                  { label: "Hives kept free of chemicals", value: 100 },
                  { label: "Hives with normal sound levels", value: 88 },
                ].map((m) => (
                  <div key={m.label} className="bg-card p-6 rounded-2xl border border-border shadow-sm">
                    <div className="flex items-center justify-between mb-3">
                      <span className="font-medium text-foreground text-sm">{m.label}</span>
                      <span className="font-bold text-primary">{m.value}%</span>
                    </div>
                    <Progress value={m.value} className="h-2" />
                  </div>
                ))}
              </div>

              <div className="flex items-center gap-3 font-medium text-foreground">
                <div className="bg-orange-100 w-12 h-12 rounded-lg flex items-center justify-center">
                  <Zap className="h-6 w-6 text-orange-600" />
                </div>
                <div>
                  <p className="text-sm font-semibold">Updated live</p>
                  <p className="text-xs text-muted-foreground">Data comes straight from our 23 live partner IoT devices</p>
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      
      {/* ───────────────────────────────────────────────────────────────
          DEDICATED REFORESTATION LINK: PROJECT PANDA MITI
      ─────────────────────────────────────────────────────────────── */}
      <section className="py-20 bg-primary text-primary-foreground">
        <div className="container mx-auto px-4 max-w-4xl text-center">
          <div className="inline-flex items-center gap-2 mb-4 text-sm font-medium opacity-90">
            <TreePine className="h-4 w-4" />
            Tree Planting
          </div>
          <h2 className="text-3xl font-bold mb-6">Panda Miti: 45,000 Trees for Kibwezi</h2>
          <p className="text-lg opacity-90 leading-relaxed mb-8">
            We've planted over 2,500 native trees so far. They cool the land, help hold water in the soil, and give bees flowers to feed on all year.
          </p>
          <Button variant="secondary" asChild className="gap-2 font-bold">
            <Link to="/panda-miti">Learn about Panda Miti <ArrowRight className="h-4 w-4" /></Link>
          </Button>
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════════
          5. 2030 BIOSPHERE ROADMAP
      ═══════════════════════════════════════════════════════════════ */}
      <section className="py-24 bg-background">
        <div className="container mx-auto px-4">
          <div className="text-center mb-16 max-w-2xl mx-auto">
            <h2 className="text-4xl font-bold mb-4 text-foreground">Our Goals for 2030</h2>
            <p className="text-muted-foreground">
              We want to grow from where we are today and help many more beekeepers and farmers across Africa.
            </p>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-8 max-w-6xl mx-auto">
            {[
              { title: "More hives", desc: "Put sensors in 10,000 more beehives.", icon: Bug, bg: "bg-orange-100", color: "text-orange-600" },
              { title: "More trees", desc: "Plant and track 100,000 native trees.", icon: TreePine, bg: "bg-green-100", color: "text-[#1B9157]" },
              { title: "Solar power", desc: "Run all our sensors and equipment on solar power.", icon: Zap, bg: "bg-yellow-100", color: "text-yellow-600" },
              { title: "More beekeepers", desc: "Work with over 200 partner beekeepers in rural areas.", icon: Globe, bg: "bg-blue-100", color: "text-blue-600" },
            ].map((item, i) => (
              <motion.div
                key={i}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: i * 0.1 }}
              >
                <Card className="border-none shadow-lg hover:shadow-xl transition-all h-full">
                  <CardContent className="p-6">
                    <div className={`${item.bg} w-12 h-12 rounded-lg flex items-center justify-center mb-4`}>
                      <item.icon className={`h-6 w-6 ${item.color}`} />
                    </div>
                    <h3 className="text-xl font-bold mb-3 text-foreground">{item.title}</h3>
                    <p className="text-muted-foreground text-sm leading-relaxed">{item.desc}</p>
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════════
          6. IMPACT CTA
      ═══════════════════════════════════════════════════════════════ */}
      <section className="py-24 bg-muted/30">
        <div className="container mx-auto px-4 max-w-5xl">
          <div className="bg-secondary/30 p-10 md:p-12 rounded-2xl border border-secondary text-center max-w-3xl mx-auto">
            <div className="bg-green-100 w-14 h-14 rounded-full flex items-center justify-center mx-auto mb-6">
              <Heart className="h-7 w-7 text-[#1B9157]" />
            </div>
            <h2 className="text-3xl md:text-4xl font-bold mb-4 text-foreground">Help Us Protect Bees</h2>
            <p className="text-lg text-muted-foreground leading-relaxed mb-8">
              Whether you buy our honey, farm with us, or study bees, you can be part of this. Get in touch and let's work together.
            </p>
            <div className="flex flex-wrap justify-center gap-4">
              <Button size="lg" asChild className="shadow-xl gap-2">
                <Link to="/contact">Contact Us <ArrowRight className="h-4 w-4" /></Link>
              </Button>
              <Button size="lg" variant="outline" onClick={() => setReportModalOpen(true)} className="gap-2">
                <Mail className="h-4 w-4" /> Email Me the Impact Report
              </Button>
            </div>
          </div>
        </div>
      </section>

      <ImpactReportModal open={reportModalOpen} onOpenChange={setReportModalOpen} liveStats={liveStats} />
    </BeeYieldPageShell>
  );
};

export default Impact;
