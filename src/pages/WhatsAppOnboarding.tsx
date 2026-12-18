import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BellRing,
  Bot,
  Camera,
  CheckCheck,
  CloudSun,
  Flower2,
  MapPin,
  MessageCircle,
  Mic,
  ShieldAlert,
  Sparkles,
  Sun,
} from 'lucide-react';
import SEO from '@/components/SEO';
import { WhatsAppPhoneConnectCard } from '@/components/beeyield/messaging/WhatsAppPhoneConnectCard';
import { cn } from '@/lib/utils';

type DemoScenario = {
  id: string;
  chip: string;
  userText: string;
  cebaReplies: { time: string; tag: string; body: string }[];
};

const DEMO_SCENARIOS: DemoScenario[] = [
  {
    id: 'briefing',
    chip: '7 AM Apiary Briefing',
    userText: 'BRIEF',
    cebaReplies: [
      {
        time: '07:00',
        tag: 'Proactive Morning Brief',
        body:
          '🐝 *BeeYield Daily Briefing — Kibwezi Yard*\n' +
          '• *Hives*: 18 active | *Forage NDVI*: 0.58 (Acacia bloom rising)\n' +
          '• *Outside Weather*: 24°C, 54% RH, 9 km/h E\n' +
          '• *Flight Window*: OPTIMAL (07:30 – 16:45)\n' +
          '• *Today’s Priority*: Inspect HIVE-04 super space before afternoon nectar peak.',
      },
    ],
  },
  {
    id: 'spray',
    chip: 'Spray-Drift Guard',
    userText: 'Neighbor wants to spray orchard at 11am. Safe for hives?',
    cebaReplies: [
      {
        time: '09:14',
        tag: 'Pollination Safety Alert',
        body:
          '⚠️ *Hold spray at 11:00 AM*\n' +
          'Active bee flight peaks between 08:00–16:00 (27°C, wind 11 km/h).\n\n' +
          '✅ *Safe Window*: Spray *after 18:15* when bees return inside and wind drops below 6 km/h, or close entrances briefly if unavoidable.',
      },
    ],
  },
  {
    id: 'pollination',
    chip: 'Pollination Update',
    userText: 'How is our mango & avocado pollination looking this week?',
    cebaReplies: [
      {
        time: '12:05',
        tag: 'Pollination Copilot',
        body:
          '🌸 *Pollination Status — Block B*\n' +
          '• *Coverage*: 12 hives on 8 acres (1.5 Hives/Acre)\n' +
          '• *Flight Hours*: 7.5 optimal hours today\n' +
          '• *Tip*: Add 2 shade boards on west row hives before 33°C midday heat so foraging stays high.',
      },
    ],
  },
  {
    id: 'swahili',
    chip: 'Kiswahili Field Check',
    userText: 'Habari CEBA, niambie hali ya mizinga leo',
    cebaReplies: [
      {
        time: '14:22',
        tag: 'Kiswahili Field Reply',
        body:
          '🐝 *Habari! Hali ya Mizinga Leo*\n' +
          '• *Hali ya Hewa*: 26°C, upepo 10 km/h — nyuki wanaruka vizuri.\n' +
          '• *Uchavushaji*: Maua ya mikorosho/acacia yana nekta nzuri.\n' +
          '• Tuma *picha ya sega* au *sauti ya mzinga (sekunde 10)* hapa WhatsApp nikupe uchunguzi wa papo hapo.',
      },
    ],
  },
];

const POKE_STEPS = [
  {
    step: '01',
    title: 'Save Contact or Tap WhatsApp',
    desc: 'Download the CEBA AI Contact Card (.vcf), scan the QR code, or enter your phone number so CEBA texts you first.',
    icon: MessageCircle,
  },
  {
    step: '02',
    title: 'Text “Hi” or Drop a Farm Pin',
    desc: 'No extra app or password required. Share your county, WhatsApp Location Pin, or link your existing BeeYield farm in 1 tap.',
    icon: MapPin,
  },
  {
    step: '03',
    title: 'Get Proactive Briefings & Alerts',
    desc: 'CEBA watches your apiaries, flight weather, spray windows, and pollination blooms—texting you before problems hit.',
    icon: BellRing,
  },
];

const CAPABILITIES = [
  {
    icon: Sun,
    title: 'Morning Apiary Briefings',
    desc: 'Wake up to concise 7 AM WhatsApp summaries of your hives, local flight hours, and today’s field priority.',
  },
  {
    icon: CloudSun,
    title: 'Weather & Spray-Drift Alerts',
    desc: 'Real-time wind, rain, heat-stress, and chemical-spray timing warnings before you open a hive or spray an orchard.',
  },
  {
    icon: Flower2,
    title: 'Pollination & Bloom Tracking',
    desc: 'Stocking density advice (hives/acre), bloom intensity updates, and NDVI forage alerts for growers & beekeepers.',
  },
  {
    icon: Camera,
    title: 'Comb Photo & Voice Note AI',
    desc: 'Snap a brood comb photo or send a 10-second hive buzz voice note inside WhatsApp for instant BeeVision & BeeSound checks.',
  },
  {
    icon: ShieldAlert,
    title: 'Colony & Varroa Protection',
    desc: 'Log inspections by text, track Varroa treatments, and get early dearth or swarming alerts.',
  },
  {
    icon: Mic,
    title: 'English & Kiswahili Native',
    desc: 'Text or send voice notes naturally in English or Kiswahili—CEBA adapts automatically.',
  },
];

const WhatsAppOnboarding: React.FC = () => {
  const [activeScenarioId, setActiveScenarioId] = useState<string>(DEMO_SCENARIOS[0].id);
  const scenario =
    DEMO_SCENARIOS.find((s) => s.id === activeScenarioId) || DEMO_SCENARIOS[0];

  return (
    <div className="min-h-screen bg-[#FAF8F3] text-stone-900">
      <SEO
        title="CEBA AI on WhatsApp | BeeYield"
        description="Get CEBA AI right inside WhatsApp—proactive morning apiary briefings, pollination alerts, weather flight windows, and instant colony advice with zero extra apps."
        url="/whatsapp"
      />

      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-stone-200/80 bg-gradient-to-b from-[#12261E] via-[#153125] to-[#1A3D2E] text-white pt-16 pb-20">
        <div className="pointer-events-none absolute -top-24 right-0 w-96 h-96 rounded-full bg-[#25D366]/15 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-0 w-96 h-96 rounded-full bg-amber-400/10 blur-3xl" />

        <div className="container mx-auto max-w-6xl px-4 sm:px-6 relative z-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            {/* Left Pitch */}
            <div className="lg:col-span-6 space-y-6">
              <div className="inline-flex items-center gap-2 rounded-full border border-[#25D366]/40 bg-[#25D366]/15 px-3.5 py-1 text-xs font-bold text-[#86EFAC]">
                <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                <span>WhatsApp-Native AI Agent · Poke-Style Proactive Copilot</span>
              </div>

              <h1 className="text-4xl sm:text-5xl font-bold tracking-tight leading-[1.08]">
                CEBA AI, right inside{' '}
                <span className="text-[#25D366]">WhatsApp.</span>
              </h1>

              <p className="text-base sm:text-lg text-emerald-100/85 leading-relaxed max-w-xl">
                No dashboards to remember. Just save CEBA to your phone contacts like a trusted
                agronomist—and get proactive apiary briefings, pollination updates, weather flight
                alerts, and colony answers directly in WhatsApp.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <a
                  href="#get-ceba-whatsapp"
                  className="h-11 px-5 rounded-full bg-[#25D366] hover:bg-[#1ebe5c] text-[#0B1F16] font-bold text-sm inline-flex items-center gap-2 shadow-lg transition-colors"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Get CEBA on My Phone</span>
                  <ArrowRight className="w-4 h-4" />
                </a>

                <Link
                  to="/beeyield-dashboard?tab=whatsapp"
                  className="h-11 px-5 rounded-full border border-white/25 bg-white/10 hover:bg-white/18 text-white font-semibold text-sm inline-flex items-center gap-2 transition-colors"
                >
                  <Bot className="w-4 h-4 text-emerald-300" />
                  <span>Farmer Dashboard Setup</span>
                </Link>
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-emerald-100/75 pt-2">
                <span>✓ Works on any smartphone with WhatsApp</span>
                <span>✓ English &amp; Kiswahili</span>
                <span>✓ Text, Photos, Voice Notes &amp; GPS Pins</span>
              </div>
            </div>

            {/* Right Interactive WhatsApp Phone Preview */}
            <div className="lg:col-span-6">
              <div className="max-w-md mx-auto rounded-[2rem] border border-white/15 bg-[#0B141A] shadow-2xl overflow-hidden">
                {/* WhatsApp Top Bar */}
                <div className="px-4 py-3 bg-[#1F2C34] flex items-center justify-between border-b border-white/10">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-full bg-[#25D366] text-[#0B1F16] font-extrabold text-xs flex items-center justify-center">
                      🐝
                    </div>
                    <div>
                      <p className="text-sm font-bold text-white leading-tight flex items-center gap-1.5">
                        <span>CEBA AI (BeeYield)</span>
                        <span className="inline-block w-2 h-2 rounded-full bg-[#25D366]" />
                      </p>
                      <p className="text-[11px] text-emerald-300/85">
                        Official Apiary &amp; Pollination Agent
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-white/10 text-white/75">
                    Live Preview
                  </span>
                </div>

                {/* Chat Thread */}
                <div className="p-4 space-y-3 min-h-[290px] bg-[#0B141A]">
                  <div className="flex justify-end">
                    <div className="max-w-[82%] rounded-2xl rounded-tr-sm bg-[#005C4B] text-white px-3.5 py-2 text-xs shadow-sm space-y-1">
                      <p>{scenario.userText}</p>
                      <div className="flex items-center justify-end gap-1 text-[10px] text-emerald-200/70">
                        <span>Just now</span>
                        <CheckCheck className="w-3 h-3 text-sky-300" />
                      </div>
                    </div>
                  </div>

                  {scenario.cebaReplies.map((r, idx) => (
                    <div key={idx} className="flex justify-start">
                      <div className="max-w-[90%] rounded-2xl rounded-tl-sm bg-[#202C33] text-stone-100 px-3.5 py-2.5 text-xs shadow-sm space-y-1.5 border border-white/5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[#25D366]">
                            {r.tag}
                          </span>
                          <span className="text-[10px] text-white/45">{r.time}</span>
                        </div>
                        <p className="whitespace-pre-line leading-relaxed text-stone-100/95">
                          {r.body}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Tappable Scenario Selector */}
                <div className="px-3.5 py-3 bg-[#1F2C34] border-t border-white/10 space-y-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-white/55">
                    Try a farmer interaction:
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {DEMO_SCENARIOS.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setActiveScenarioId(s.id)}
                        className={cn(
                          'px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors cursor-pointer',
                          s.id === activeScenarioId
                            ? 'bg-[#25D366] text-[#0B1F16]'
                            : 'bg-white/10 text-white/80 hover:bg-white/20'
                        )}
                      >
                        {s.chip}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Main Acquisition / Phone Onboarding Card */}
      <section id="get-ceba-whatsapp" className="py-14 sm:py-16">
        <div className="container mx-auto max-w-5xl px-4 sm:px-6 space-y-10">
          <WhatsAppPhoneConnectCard isAuthenticated={false} />

          {/* 3-Step Poke-Style Flow */}
          <div className="space-y-4">
            <div className="text-center space-y-1">
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                How Farmers Get CEBA
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-stone-900">
                From phone contact to daily hive briefings in 30 seconds
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {POKE_STEPS.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.step}
                    className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700">
                        <Icon className="w-5 h-5" />
                      </div>
                      <span className="font-mono text-xs font-bold text-stone-400">
                        STEP {item.step}
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-stone-900">{item.title}</h3>
                    <p className="text-xs text-stone-600 leading-relaxed">{item.desc}</p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Capabilities Grid */}
          <div className="space-y-4 pt-2">
            <div className="text-center space-y-1">
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                What CEBA Delivers on WhatsApp
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-stone-900">
                Proactive updates + instant field answers
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {CAPABILITIES.map((cap) => {
                const Icon = cap.icon;
                return (
                  <div
                    key={cap.title}
                    className="rounded-2xl border border-stone-200 bg-white p-5 space-y-2.5 shadow-xs"
                  >
                    <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200/80 flex items-center justify-center text-amber-700">
                      <Icon className="w-4 h-4" />
                    </div>
                    <h3 className="text-sm font-bold text-stone-900">{cap.title}</h3>
                    <p className="text-xs text-stone-600 leading-relaxed">{cap.desc}</p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Sync Existing Farm CTA */}
          <div className="rounded-3xl bg-[#12261E] text-white p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h3 className="text-lg sm:text-xl font-bold">
                Already have hives &amp; apiaries on BeeYield?
              </h3>
              <p className="text-xs sm:text-sm text-emerald-100/80">
                Sign in to generate your personal 1-tap <code className="font-mono text-[#25D366]">CONNECT</code> link and configure custom proactive recipes.
              </p>
            </div>
            <Link
              to="/beeyield-dashboard?tab=whatsapp"
              className="h-10 px-5 rounded-full bg-[#25D366] hover:bg-[#1ebe5c] text-[#0B1F16] font-bold text-xs inline-flex items-center gap-2 shrink-0 self-start sm:self-center transition-colors"
            >
              <span>Open WhatsApp Setup</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
};

export default WhatsAppOnboarding;
