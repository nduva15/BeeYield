import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BellRing,
  Bot,
  CalendarClock,
  Camera,
  CheckCheck,
  Code2,
  Flower2,
  Lock,
  LogIn,
  MapPin,
  MessageCircle,
  Mic,
  Radar,
  Radio,
  ShieldAlert,
  Sparkles,
  UserPlus,
  Zap,
} from 'lucide-react';
import { toast } from 'sonner';
import SEO from '@/components/SEO';
import { WhatsAppPhoneConnectCard } from '@/components/beeyield/messaging/WhatsAppPhoneConnectCard';
import BeeYieldLoginForm from '@/components/auth/beeyield/BeeYieldLoginForm';
import BeeYieldRegisterForm from '@/components/auth/beeyield/BeeYieldRegisterForm';
import BeeYieldForgotPasswordForm from '@/components/auth/beeyield/BeeYieldForgotPasswordForm';
import { useAuth } from '@/contexts/AuthContext';
import { isSoleAdminEmail } from '@/config/constants';
import { isEmailVerifiedUser } from '@/lib/emailVerification';
import { cn } from '@/lib/utils';

type DemoScenario = {
  id: string;
  pillarBadge: string;
  chip: string;
  userText: string;
  cebaReplies: {
    time: string;
    tag: string;
    body: string;
    actionButtons?: string[];
  }[];
};

const DEMO_SCENARIOS: DemoScenario[] = [
  {
    id: 'pillar1_unified',
    pillarBadge: 'Pillar 1 · Unified Copilot',
    chip: 'Hive 12 Drop (ApiSense)',
    userText: 'Why did Hive 12 lose weight overnight? Check weather & ApiSense.',
    cebaReplies: [
      {
        time: '06:42',
        tag: 'Pillar 1 · ApiSense + Weather + Ledger',
        body:
          '🐝 *Hive 12 Overnight Diagnostics — Block B*\n' +
          '• *Weight Delta*: -0.9 kg overnight (ApiSense Scale)\n' +
          '• *Brood Temp*: 31.8°C (3.1°C swing vs 34.9°C baseline)\n' +
          '• *Weather / PLIP*: Cool 11°C night, nectar dearth risk moderate\n' +
          '• *Next Step*: Check brood pattern & stores before 09:30 flight peak.',
      },
    ],
  },
  {
    id: 'pillar2_recipes',
    pillarBadge: 'Pillar 2 · CEBA Recipes',
    chip: 'Block B Recipe & Co-op',
    userText: 'Alert Block B if weight drops > 0.8 kg or avocado bloom foraging drops, and share with our 50-farmer co-op.',
    cebaReplies: [
      {
        time: '08:15',
        tag: 'Pillar 2 · Natural-Language Recipe Active',
        body:
          '⚡ *CEBA Recipe Compiled & Shared (50 Farmers)*\n' +
          '• *Rule 1*: Block B weight drop > 0.8 kg / swarming trigger → WhatsApp + SMS\n' +
          '• *Rule 2*: Avocado & Macadamia bloom foraging drop → Morning alert\n' +
          '• *Co-op Pack*: Published to Kibwezi Growers Co-op (50 members synced).',
      },
    ],
  },
  {
    id: 'pillar3_scheduler',
    pillarBadge: 'Pillar 3 · Field Scheduler',
    chip: 'Voice-to-Log & Spray Guard',
    userText:
      'Just fed Hive 14 sugar syrup and saw two queen cells in Hive 9—remind me to re-check Hive 9 on Thursday at 6 AM',
    cebaReplies: [
      {
        time: '10:05',
        tag: 'Pillar 3 · Voice-to-Log + Scheduler',
        body:
          '🎙️ *Logged & Scheduled Automatically*\n' +
          '• *Feeding Log*: Hive 14 — Sugar syrup recorded\n' +
          '• *Brood Observation*: Hive 9 — 2 queen cells flagged (swarm risk)\n' +
          '• *Reminder Set*: Thu 06:00 AM WhatsApp ping + added to Morning Checklist\n' +
          '• *Spray Guard*: Block B orchard spray alerts armed (12h & 2h before).',
      },
    ],
  },
  {
    id: 'pillar4_watchdog',
    pillarBadge: 'Pillar 4 · Colony Watchdog',
    chip: '550 Hz & Hive 7 Varroa',
    userText: 'Run Colony Watchdog check on Hive 9 acoustics and Hive 7 Varroa follow-up.',
    cebaReplies: [
      {
        time: '13:20',
        tag: 'Pillar 4 · Watchdog + Episodic Memory',
        body:
          '🚨 *Watchdog Alert — Hive 9 & Hive 7*\n' +
          '• *Hive 9 Acoustics*: 550 Hz swarming signature (100–1,000 Hz band) + queen cells\n' +
          '• *Hive 7 Memory*: 2-week Varroa treatment follow-up due today (4.5 mites/100 bees)\n' +
          '• *Tap below for instant triage:*',
        actionButtons: ['Full Metrics', 'Log Inspection', 'Call Field Officer'],
      },
    ],
  },
  {
    id: 'pillar5_kitchen',
    pillarBadge: 'Pillar 5 · CEBA Kitchen',
    chip: 'LoRaWAN + QR & M-Pesa',
    userText: 'Generate QR batch & M-Pesa payout preview for 42.5 kg Avocado honey harvest.',
    cebaReplies: [
      {
        time: '16:10',
        tag: 'Pillar 5 · CEBA Kitchen Hooks',
        body:
          '🍳 *Traceability & Payout Hook Dispatched*\n' +
          '• *Hardware*: LoRaWAN & MQTT nodes synced (sensors_connected: true)\n' +
          '• *QR Batch*: BY-2026-AVO-042 (17.4% moisture · SHA-256 sealed)\n' +
          '• *M-Pesa Preview*: KES 28,900 (42.5 kg @ KES 680/kg) + ERP inventory synced.',
      },
    ],
  },
  {
    id: 'swahili',
    pillarBadge: 'Kiswahili Native',
    chip: 'Kiswahili Field Check',
    userText: 'Habari CEBA, nimelisha Mzinga 14 sharubati na nimeona seli za malkia Mzinga 9',
    cebaReplies: [
      {
        time: '14:22',
        tag: 'Kiswahili Field Reply',
        body:
          '🐝 *Nimehifadhi Taarifa Yako!*\n' +
          '• *Mzinga 14*: Kulisha sharubati kumeandikwa.\n' +
          '• *Mzinga 9*: Seli za malkia zimewekwa kwenye orodha ya ukaguzi wa saa 12 asubuhi.\n' +
          '• Tuma *picha ya sega* au *sauti ya mzinga (sekunde 10)* hapa WhatsApp kwa uchunguzi wa papo hapo.',
      },
    ],
  },
];

const POKE_STEPS = [
  {
    step: '01',
    title: 'Save Contact or Tap WhatsApp',
    desc: 'Download the CEBA AI Contact Card (.vcf), scan the QR code, or enter your phone number so CEBA texts you first across WhatsApp, SMS, or Telegram.',
    icon: MessageCircle,
  },
  {
    step: '02',
    title: 'Sign In or Sign Up via BeeYield',
    desc: 'Sign in or sign up with your BeeYield Dashboard account so CEBA links directly to your apiaries, hives, and daily briefings.',
    icon: MapPin,
  },
  {
    step: '03',
    title: '5-Pillar Proactive Field Protection',
    desc: 'CEBA watches hive weight, 100–1,000 Hz acoustics, Varroa follow-ups, pollination blooms, and spray windows—texting you before problems hit.',
    icon: BellRing,
  },
];

const FIVE_PILLAR_MAP = [
  {
    pillar: 'Pillar 1',
    pokeModel: 'Poke Unified Inbox',
    cebaName: 'Unified WhatsApp / SMS / Telegram Copilot',
    icon: MessageCircle,
    summary:
      'One messaging thread uniting ApiSense hive scales, PLIP satellite forage, FrameSense comb vision, weather, harvest ledgers, and pollination schedules.',
    highlight: 'Example: Instant root-cause diagnosis when Hive 12 drops 0.9 kg overnight.',
  },
  {
    pillar: 'Pillar 2',
    pokeModel: 'Poke Recipes & Sharing',
    cebaName: 'CEBA Recipes & 50-Farmer Co-op Sharing',
    icon: Zap,
    summary:
      'Natural-language rules compiled into persistent automations for Block B > 0.8 kg drops, swarming, and avocado/macadamia bloom foraging dips.',
    highlight: 'Share proven recipes across a 50-farmer cooperative in 1 tap.',
  },
  {
    pillar: 'Pillar 3',
    pokeModel: 'Poke Reminders & Briefs',
    cebaName: 'Field Scheduler, Voice-to-Log & Spray Safety',
    icon: CalendarClock,
    summary:
      'Turn voice notes ("fed Hive 14 syrup, 2 queen cells in Hive 9—remind Thu 6 AM") into feeding logs, morning checklists, and 12h + 2h spray warnings.',
    highlight: 'Automated pre-bloom placement, mid-bloom checks, and safe spray windows.',
  },
  {
    pillar: 'Pillar 4',
    pokeModel: 'Poke Proactive Watchdog',
    cebaName: 'Colony & Farm Watchdog + Episodic Memory',
    icon: Radar,
    summary:
      'Detects 100–1,000 Hz swarming acoustics, brood thermal swings, and remembers per-hive history like Hive 7 2-week Varroa follow-up checks.',
    highlight: 'Includes one-tap Full Metrics, Log Inspection & Call Field Officer buttons.',
  },
  {
    pillar: 'Pillar 5',
    pokeModel: 'Poke Kitchen & Hooks',
    cebaName: 'CEBA Kitchen (Hardware, JsonLogic & Payouts)',
    icon: Code2,
    summary:
      'Connect LoRaWAN, MQTT, ApiSense, and PLIP sensors, deploy versioned crop JsonLogic packs, and trigger QR traceability, ERP sync, and M-Pesa payouts.',
    highlight: 'Scoped RBAC roles from field officers to co-op admins and developers.',
  },
];

const CAPABILITIES = [
  {
    icon: MessageCircle,
    title: 'Unified Multi-Channel Copilot',
    desc: 'Connect WhatsApp, SMS, and Telegram to ApiSense scales, PLIP forage maps, FrameSense comb AI, and harvest ledgers.',
  },
  {
    icon: Zap,
    title: 'Co-op Recipes & Thresholds',
    desc: 'Trigger alerts for Block B > 0.8 kg overnight drops or avocado/macadamia bloom dips—and share recipes across 50-farmer cooperatives.',
  },
  {
    icon: Mic,
    title: 'Voice-to-Log & Morning Checklist',
    desc: 'Speak natural English or Kiswahili updates to log Hive 14 feeding, flag Hive 9 queen cells, and schedule 6 AM crew reminders.',
  },
  {
    icon: Flower2,
    title: 'Pollination & 12h/2h Spray Guard',
    desc: 'Coordinate pre-bloom hive placement, stocking density, and automatic 12-hour + 2-hour advance chemical spray safety alerts.',
  },
  {
    icon: ShieldAlert,
    title: 'Watchdog & 2-Week Varroa Memory',
    desc: 'Analyze 100–1,000 Hz hive acoustics, track Hive 7 Varroa follow-ups, and respond via one-tap Full Metrics, Log Inspection, or Call Field Officer.',
  },
  {
    icon: Radio,
    title: 'LoRaWAN, QR Traceability & M-Pesa',
    desc: 'Ingest LoRaWAN/MQTT sensor telemetry, deploy versioned crop JsonLogic packs, and trigger QR honey batches, ERP sync, and M-Pesa payouts.',
  },
];

const WhatsAppOnboarding: React.FC = () => {
  const navigate = useNavigate();
  const { beeyieldUser, beeyieldSession, beeyieldAccess, beeyieldAccessLoading } = useAuth();
  const isBeeYieldAuthenticated = Boolean(
    beeyieldUser?.id &&
      beeyieldSession?.access_token &&
      isEmailVerifiedUser(beeyieldUser) &&
      !beeyieldAccessLoading &&
      (isSoleAdminEmail(beeyieldUser?.email) || beeyieldAccess === true),
  );
  const [authMode, setAuthMode] = useState<'login' | 'register' | 'forgot-password'>('login');
  const whatsappReturnTo = '/beeyield-dashboard?tab=whatsapp';
  const whatsappReturnToQuery = encodeURIComponent(whatsappReturnTo);

  const [activeScenarioId, setActiveScenarioId] = useState<string>(DEMO_SCENARIOS[0].id);
  const scenario =
    DEMO_SCENARIOS.find((s) => s.id === activeScenarioId) || DEMO_SCENARIOS[0];

  return (
    <div className="min-h-screen bg-[#FAF8F3] text-stone-900">
      <SEO
        title="CEBA AI on WhatsApp | 5-Pillar Apiary & Pollination Copilot · BeeYield"
        description="Get CEBA AI right inside WhatsApp—5-pillar proactive apiary copilot with voice-to-log field scheduling, colony acoustic watchdog, co-op recipes, and LoRaWAN/M-Pesa kitchen hooks."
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
                <span>5-Pillar WhatsApp-Native AI Agent · Adapted from Poke</span>
              </div>

              <h1 className="text-4xl sm:text-5xl font-bold tracking-tight leading-[1.08]">
                CEBA AI, right inside{' '}
                <span className="text-[#25D366]">WhatsApp.</span>
              </h1>

              <p className="text-base sm:text-lg text-emerald-100/85 leading-relaxed max-w-xl">
                No dashboards to remember. Save CEBA to your phone contacts like a trusted
                agronomist—and get proactive colony watchdog alerts, voice-to-log scheduling,
                co-op recipes, and LoRaWAN-to-M-Pesa workflows straight in WhatsApp.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                {isBeeYieldAuthenticated ? (
                  <>
                    <a
                      href="#get-ceba-whatsapp"
                      className="h-11 px-5 rounded-full bg-[#25D366] hover:bg-[#1ebe5c] text-[#0B1F16] font-bold text-sm inline-flex items-center gap-2 shadow-lg transition-colors"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>Connect My WhatsApp</span>
                      <ArrowRight className="w-4 h-4" />
                    </a>

                    <Link
                      to={whatsappReturnTo}
                      className="h-11 px-5 rounded-full border border-white/25 bg-white/10 hover:bg-white/18 text-white font-semibold text-sm inline-flex items-center gap-2 transition-colors"
                    >
                      <Bot className="w-4 h-4 text-emerald-300" />
                      <span>Open BeeYield WhatsApp Hub</span>
                    </Link>
                  </>
                ) : (
                  <>
                    <Link
                      to={`/beeyield-login?returnTo=${whatsappReturnToQuery}`}
                      className="h-11 px-5 rounded-full bg-[#25D366] hover:bg-[#1ebe5c] text-[#0B1F16] font-bold text-sm inline-flex items-center gap-2 shadow-lg transition-colors"
                    >
                      <LogIn className="w-4 h-4" />
                      <span>Sign In to BeeYield</span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>

                    <Link
                      to={`/beeyield-login?mode=register&returnTo=${whatsappReturnToQuery}`}
                      className="h-11 px-5 rounded-full border border-white/25 bg-white/10 hover:bg-white/18 text-white font-semibold text-sm inline-flex items-center gap-2 transition-colors"
                    >
                      <UserPlus className="w-4 h-4 text-emerald-300" />
                      <span>Sign Up for BeeYield</span>
                    </Link>

                    <a
                      href="#get-ceba-whatsapp"
                      className="h-11 px-4 rounded-full text-emerald-100/85 hover:text-white font-semibold text-xs inline-flex items-center gap-1.5 transition-colors"
                    >
                      <span>Sign In Below</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </a>
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-emerald-100/75 pt-2">
                <span>✓ WhatsApp, SMS &amp; Telegram</span>
                <span>✓ English &amp; Kiswahili Voice-to-Log</span>
                <span>✓ ApiSense, PLIP, FrameSense &amp; LoRaWAN</span>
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
                        {scenario.pillarBadge}
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-white/10 text-white/75">
                    Live Preview
                  </span>
                </div>

                {/* Chat Thread */}
                <div className="p-4 space-y-3 min-h-[300px] bg-[#0B141A]">
                  <div className="flex justify-end">
                    <div className="max-w-[84%] rounded-2xl rounded-tr-sm bg-[#005C4B] text-white px-3.5 py-2 text-xs shadow-sm space-y-1">
                      <p>{scenario.userText}</p>
                      <div className="flex items-center justify-end gap-1 text-[10px] text-emerald-200/70">
                        <span>Just now</span>
                        <CheckCheck className="w-3 h-3 text-sky-300" />
                      </div>
                    </div>
                  </div>

                  {scenario.cebaReplies.map((r, idx) => (
                    <div key={idx} className="flex justify-start">
                      <div className="max-w-[92%] rounded-2xl rounded-tl-sm bg-[#202C33] text-stone-100 px-3.5 py-2.5 text-xs shadow-sm space-y-2 border border-white/5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[#25D366]">
                            {r.tag}
                          </span>
                          <span className="text-[10px] text-white/45">{r.time}</span>
                        </div>
                        <p className="whitespace-pre-line leading-relaxed text-stone-100/95">
                          {r.body}
                        </p>
                        {r.actionButtons && r.actionButtons.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {r.actionButtons.map((btn) => (
                              <span
                                key={btn}
                                className="px-2.5 py-1 rounded-lg bg-[#25D366]/15 border border-[#25D366]/40 text-[#86EFAC] text-[10px] font-bold"
                              >
                                ▸ {btn}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Tappable Scenario Selector */}
                <div className="px-3.5 py-3 bg-[#1F2C34] border-t border-white/10 space-y-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-white/55">
                    Explore all 5 CEBA Pillars in WhatsApp:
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

      {/* Main Acquisition / BeeYield Dashboard Auth + Phone Onboarding */}
      <section id="get-ceba-whatsapp" className="py-14 sm:py-16">
        <div className="container mx-auto max-w-5xl px-4 sm:px-6 space-y-12">
          {isBeeYieldAuthenticated ? (
            <WhatsAppPhoneConnectCard
              isAuthenticated={true}
              initialPhone={String(
                beeyieldUser?.user_metadata?.whatsapp_phone ||
                  beeyieldUser?.user_metadata?.phone ||
                  '',
              )}
            />
          ) : (
            <div className="rounded-3xl border border-emerald-200/80 bg-white p-6 sm:p-8 shadow-sm grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              <div className="lg:col-span-5 space-y-4">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-[11px] font-bold text-emerald-800">
                  <Lock className="w-3.5 h-3.5 text-[#075E54]" />
                  <span>BeeYield Dashboard Account Required</span>
                </div>
                <h2 className="text-2xl font-bold tracking-tight text-stone-900">
                  Sign in or sign up with BeeYield Dashboard for CEBA AI WhatsApp
                </h2>
                <p className="text-sm text-stone-600 leading-relaxed">
                  CEBA AI WhatsApp uses your <strong>BeeYield Dashboard</strong> account so your apiaries, hives, hourly datapoints, and proactive alerts remain privately synced to you.
                </p>
                <div className="rounded-2xl border border-stone-200 bg-[#FAF8F3] p-4 space-y-2 text-xs text-stone-700">
                  <p className="font-bold text-stone-900">After signing in you unlock:</p>
                  <ul className="space-y-1.5 text-stone-600">
                    <li>• Personal 1-tap <code className="font-mono font-bold text-emerald-800">CONNECT</code> link &amp; QR code</li>
                    <li>• WhatsApp phone number OTP verification &amp; 7 AM daily briefings</li>
                    <li>• Full 5-pillar CEBA AI chat, comb scans &amp; hive hourly reports</li>
                  </ul>
                </div>
                <div className="flex flex-wrap gap-2.5 pt-1">
                  <Link
                    to={`/beeyield-login?returnTo=${whatsappReturnToQuery}`}
                    className="h-10 px-4 rounded-xl bg-beeyield-green hover:bg-beeyield-green/90 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>Open BeeYield Sign In</span>
                  </Link>
                  <Link
                    to={`/beeyield-login?mode=register&returnTo=${whatsappReturnToQuery}`}
                    className="h-10 px-4 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 text-stone-800 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Open BeeYield Sign Up</span>
                  </Link>
                </div>
              </div>

              <div className="lg:col-span-7 rounded-2xl border border-stone-200 bg-[#FDFCF9] p-5 sm:p-6 space-y-5">
                {authMode !== 'forgot-password' && (
                  <div className="grid grid-cols-2 rounded-xl bg-stone-200/70 p-1 text-xs font-bold">
                    <button
                      type="button"
                      onClick={() => setAuthMode('login')}
                      className={cn(
                        'rounded-lg py-2 transition-colors cursor-pointer',
                        authMode === 'login'
                          ? 'bg-white text-stone-900 shadow-xs'
                          : 'text-stone-600 hover:text-stone-900',
                      )}
                    >
                      Sign In
                    </button>
                    <button
                      type="button"
                      onClick={() => setAuthMode('register')}
                      className={cn(
                        'rounded-lg py-2 transition-colors cursor-pointer',
                        authMode === 'register'
                          ? 'bg-white text-stone-900 shadow-xs'
                          : 'text-stone-600 hover:text-stone-900',
                      )}
                    >
                      Sign Up
                    </button>
                  </div>
                )}

                {authMode === 'login' && (
                  <BeeYieldLoginForm
                    idPrefix="wa-page-login"
                    returnTo={whatsappReturnTo}
                    onSuccess={() => navigate(whatsappReturnTo)}
                    onSwitchToRegister={() => setAuthMode('register')}
                    onForgotPassword={() => setAuthMode('forgot-password')}
                  />
                )}

                {authMode === 'register' && (
                  <BeeYieldRegisterForm
                    idPrefix="wa-page-reg"
                    returnTo={whatsappReturnTo}
                    onSuccess={() => {
                      toast.success('BeeYield account created! Sign in to connect WhatsApp.');
                      setAuthMode('login');
                    }}
                    onSwitchToLogin={() => setAuthMode('login')}
                  />
                )}

                {authMode === 'forgot-password' && (
                  <BeeYieldForgotPasswordForm
                    idPrefix="wa-page-forgot"
                    onBackToLogin={() => setAuthMode('login')}
                  />
                )}
              </div>
            </div>
          )}

          {/* 3-Step Poke-Style Flow */}
          <div className="space-y-4">
            <div className="text-center space-y-1">
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                How Farmers Get CEBA
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-stone-900">
                From phone contact to 5-pillar hive protection in 30 seconds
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

          {/* 5-Pillar Architecture & Poke-to-CEBA Feature Map */}
          <div className="space-y-5 pt-2">
            <div className="text-center space-y-1.5">
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                5-Pillar Architecture &amp; Poke-to-CEBA Feature Map
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-stone-900">
                How Poke’s proactive agent model translates to African apiculture
              </h2>
              <p className="text-xs sm:text-sm text-stone-600 max-w-2xl mx-auto">
                Every Poke pattern—unified messaging, natural-language recipes, proactive scheduling, watchdog memory, and developer kitchen hooks—is tailored for commercial beekeepers, pollinators, and honey cooperatives.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {FIVE_PILLAR_MAP.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.pillar}
                    className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-bold uppercase tracking-wider">
                          {item.pillar}
                        </span>
                        <span className="text-[10px] font-mono text-stone-500">
                          {item.pokeModel}
                        </span>
                      </div>

                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-amber-50 border border-amber-200/80 flex items-center justify-center text-amber-700 shrink-0">
                          <Icon className="w-4 h-4" />
                        </div>
                        <h3 className="text-sm font-bold text-stone-900 leading-snug">
                          {item.cebaName}
                        </h3>
                      </div>

                      <p className="text-xs text-stone-600 leading-relaxed">{item.summary}</p>
                    </div>

                    <div className="rounded-xl bg-[#FAF8F3] border border-stone-200/80 px-3 py-2 text-[11px] font-medium text-stone-700">
                      {item.highlight}
                    </div>
                  </div>
                );
              })}

              {/* 6th Card: Multi-Modal Edge Card */}
              <div className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-[#12261E] to-[#1A3D2E] text-white p-5 shadow-xs flex flex-col justify-between gap-3">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2.5 py-0.5 rounded-full bg-[#25D366]/20 border border-[#25D366]/40 text-[#86EFAC] text-[10px] font-bold uppercase tracking-wider">
                      Field-Ready Edge
                    </span>
                    <Camera className="w-4 h-4 text-amber-300" />
                  </div>
                  <h3 className="text-base font-bold leading-snug">
                    Comb Photos + 10-Second Hive Audio Notes
                  </h3>
                  <p className="text-xs text-emerald-100/85 leading-relaxed">
                    Snap a brood frame with FrameSense or record a 10-second hive buzz in WhatsApp—CEBA runs BeeVision &amp; 100–1,000 Hz BeeSound checks with zero extra apps.
                  </p>
                </div>

                <Link
                  to="/beeyield-dashboard?tab=whatsapp"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[#25D366] hover:underline"
                >
                  <span>Try all 5 Pillars in Dashboard</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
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
                {isBeeYieldAuthenticated
                  ? 'Manage CEBA AI WhatsApp inside your BeeYield Dashboard'
                  : 'Use your BeeYield Dashboard account for CEBA AI WhatsApp'}
              </h3>
              <p className="text-xs sm:text-sm text-emerald-100/80">
                Sign in or create your BeeYield Dashboard account to generate your 1-tap <code className="font-mono text-[#25D366]">CONNECT</code> link, configure Co-op Recipes, schedule pollination/spray alerts, and connect CEBA Kitchen hardware hooks.
              </p>
            </div>
            {isBeeYieldAuthenticated ? (
              <Link
                to={whatsappReturnTo}
                className="h-10 px-5 rounded-full bg-[#25D366] hover:bg-[#1ebe5c] text-[#0B1F16] font-bold text-xs inline-flex items-center gap-2 shrink-0 self-start sm:self-center transition-colors"
              >
                <span>Open WhatsApp Hub</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            ) : (
              <div className="flex flex-wrap items-center gap-2.5 shrink-0 self-start sm:self-center">
                <Link
                  to={`/beeyield-login?returnTo=${whatsappReturnToQuery}`}
                  className="h-10 px-5 rounded-full bg-[#25D366] hover:bg-[#1ebe5c] text-[#0B1F16] font-bold text-xs inline-flex items-center gap-2 transition-colors"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Sign In to BeeYield</span>
                </Link>
                <Link
                  to={`/beeyield-login?mode=register&returnTo=${whatsappReturnToQuery}`}
                  className="h-10 px-4 rounded-full border border-white/25 bg-white/10 hover:bg-white/20 text-white font-bold text-xs inline-flex items-center gap-2 transition-colors"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Create BeeYield Account</span>
                </Link>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};

export default WhatsAppOnboarding;
