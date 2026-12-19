import React, { useCallback, useEffect, useState } from 'react';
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
  Loader2,
  Lock,
  LogIn,
  MapPin,
  MessageCircle,
  Mic,
  Radar,
  Radio,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  UserPlus,
  Zap,
} from 'lucide-react';
import { toast } from 'sonner';
import SEO from '@/components/SEO';
import { WhatsAppPhoneConnectCard } from '@/components/beeyield/messaging/WhatsAppPhoneConnectCard';
import { renderMessagingFormattedText } from '@/components/beeyield/messaging/messagingUtils';
import BeeYieldLoginForm from '@/components/auth/beeyield/BeeYieldLoginForm';
import BeeYieldRegisterForm from '@/components/auth/beeyield/BeeYieldRegisterForm';
import BeeYieldForgotPasswordForm from '@/components/auth/beeyield/BeeYieldForgotPasswordForm';
import { useAuth } from '@/contexts/AuthContext';
import { isSoleAdminEmail } from '@/config/constants';
import { isEmailVerifiedUser } from '@/lib/emailVerification';
import {
  getLiveDashboardWeatherSnapshot,
  testCebaMessaging,
} from '@/services/cebaMessagingService';
import { cn } from '@/lib/utils';

type WorkflowPreviewCard = {
  id: string;
  pillarBadge: string;
  chip: string;
  promptLabel: string;
  summaryTitle: string;
  bullets: string[];
};

const WORKFLOW_CAPABILITY_CARDS: WorkflowPreviewCard[] = [
  {
    id: 'pillar1_unified',
    pillarBadge: 'Pillar 1 · Unified Copilot',
    chip: 'Dashboard Parity',
    promptLabel: 'STATUS / BRIEF',
    summaryTitle: 'Live BeeYield Dashboard Snapshot',
    bullets: [
      'Reads your real apiary count, active hives, and recorded harvest kg directly from your BeeYield account.',
      'Matches Dashboard weather and barometric pressure (atm / hPa MSL / surface hPa), wind, and flight viability.',
      'Reports real IoT hardware telemetry only when sensors are connected (sensors_connected: false otherwise).',
    ],
  },
  {
    id: 'pillar2_recipes',
    pillarBadge: 'Pillar 2 · CEBA Recipes',
    chip: 'Threshold Rules',
    promptLabel: 'Create recipe / Co-op share',
    summaryTitle: 'Natural-Language Automations',
    bullets: [
      'Compiles custom weather, pressure, wind, forage dearth, and colony alert rules into persistent automations.',
      'Evaluates rules strictly against your live Dashboard weather, hourly datapoints, and sensor readings.',
      'Supports sharing validated rule packs across partner cooperative growers.',
    ],
  },
  {
    id: 'pillar3_scheduler',
    pillarBadge: 'Pillar 3 · Field Scheduler',
    chip: 'Voice-to-Log',
    promptLabel: 'REMIND / KUMBUSHA',
    summaryTitle: 'Voice Notes, Checklists & Spray Guard',
    bullets: [
      'Turns English or Kiswahili voice notes and text updates into feeding logs, inspections, and timed reminders.',
      'Generates your morning apiary checklist and schedules pre-bloom and spray safety alerts.',
    ],
  },
  {
    id: 'pillar4_watchdog',
    pillarBadge: 'Pillar 4 · Colony Watchdog',
    chip: 'Acoustic & Memory',
    promptLabel: 'Watchdog Check',
    summaryTitle: 'Multi-Signal Triage & Episodic History',
    bullets: [
      'Monitors connected scale weight deltas, brood thermal swings, acoustic frequencies, and Varroa follow-ups.',
      'Provides one-tap Full Metrics, Log Inspection, and Field Officer escalation buttons.',
    ],
  },
  {
    id: 'pillar5_kitchen',
    pillarBadge: 'Pillar 5 · CEBA Kitchen',
    chip: 'Hardware & Hooks',
    promptLabel: 'LoRaWAN / QR / M-Pesa',
    summaryTitle: 'Connected Hardware & Traceability Hooks',
    bullets: [
      'Ingests verified LoRaWAN, MQTT, ApiSense, and PLIP payloads when devices are registered.',
      'Triggers QR honey batch seals, signed ERP inventory webhooks, and M-Pesa payout previews from real harvests.',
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
      'One messaging thread synced 1:1 with your BeeYield Dashboard: live weather, barometric pressure, PLIP satellite forage, FrameSense comb vision, harvest ledgers, and pollination schedules.',
    highlight: 'Reads your exact Dashboard telemetry and weather with zero fabricated readings.',
  },
  {
    pillar: 'Pillar 2',
    pokeModel: 'Poke Recipes & Sharing',
    cebaName: 'CEBA Recipes & Co-op Sharing',
    icon: Zap,
    summary:
      'Natural-language rules compiled into persistent automations for weight drops, barometric pressure shifts, swarming alerts, and crop bloom foraging dips.',
    highlight: 'Share proven recipes across cooperative growers in 1 tap.',
  },
  {
    pillar: 'Pillar 3',
    pokeModel: 'Poke Reminders & Briefs',
    cebaName: 'Field Scheduler, Voice-to-Log & Spray Safety',
    icon: CalendarClock,
    summary:
      'Turn English or Kiswahili voice notes into feeding logs, morning checklists, and 12h + 2h orchard spray warnings.',
    highlight: 'Automated pre-bloom placement, mid-bloom checks, and safe spray windows.',
  },
  {
    pillar: 'Pillar 4',
    pokeModel: 'Poke Proactive Watchdog',
    cebaName: 'Colony & Farm Watchdog + Episodic Memory',
    icon: Radar,
    summary:
      'Monitors connected hive acoustics, brood thermal swings, and per-hive inspection/Varroa follow-up timelines.',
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
    desc: 'Connect WhatsApp, SMS, and Telegram directly to your live BeeYield Dashboard weather, pressure, hives, and harvest ledgers.',
  },
  {
    icon: Zap,
    title: 'Co-op Recipes & Thresholds',
    desc: 'Trigger alerts on real weight drops, wind/pressure shifts, or bloom foraging dips—and share rules across cooperative apiaries.',
  },
  {
    icon: Mic,
    title: 'Voice-to-Log & Morning Checklist',
    desc: 'Speak natural English or Kiswahili updates to log feeding, flag queen observations, and schedule crew reminders.',
  },
  {
    icon: Flower2,
    title: 'Pollination & 12h/2h Spray Guard',
    desc: 'Coordinate pre-bloom hive placement, stocking density, and automatic 12-hour + 2-hour advance chemical spray safety alerts.',
  },
  {
    icon: ShieldAlert,
    title: 'Watchdog & Follow-Up Memory',
    desc: 'Analyze connected hive acoustics, track treatment follow-ups, and respond via one-tap Full Metrics, Log Inspection, or Call Field Officer.',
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

  const [activeCardId, setActiveCardId] = useState<string>(WORKFLOW_CAPABILITY_CARDS[0].id);
  const activeCard =
    WORKFLOW_CAPABILITY_CARDS.find((c) => c.id === activeCardId) || WORKFLOW_CAPABILITY_CARDS[0];

  const [liveReply, setLiveReply] = useState<string | null>(null);
  const [loadingLiveReply, setLoadingLiveReply] = useState(false);

  const fetchLiveDashboardSnapshotReply = useCallback(async () => {
    if (!isBeeYieldAuthenticated) {
      setLiveReply(null);
      return;
    }
    setLoadingLiveReply(true);
    try {
      const dashboardWeather = await getLiveDashboardWeatherSnapshot().catch(() => null);
      const res = await testCebaMessaging({
        prompt: 'STATUS',
        channel: 'whatsapp',
        execute_tools: true,
        deliver: false,
        dashboard_weather: dashboardWeather,
      });
      setLiveReply(res.reply || null);
    } catch {
      setLiveReply(null);
    } finally {
      setLoadingLiveReply(false);
    }
  }, [isBeeYieldAuthenticated]);

  useEffect(() => {
    void fetchLiveDashboardSnapshotReply();
  }, [fetchLiveDashboardSnapshotReply]);

  return (
    <div className="min-h-screen bg-[#FAF8F3] text-stone-900">
      <SEO
        title="CEBA AI on WhatsApp — Apiary Copilot"
        description="Get CEBA AI inside WhatsApp: voice-to-log apiary scheduling, colony acoustic alerts, co-op recipes, and LoRaWAN/M-Pesa tools for Kenyan beekeepers."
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
                <span>✓ Photos, Documents (PDF/CSV/Word/Excel) &amp; Audio</span>
                <span>✓ ApiSense, PLIP, FrameSense &amp; LoRaWAN</span>
              </div>
            </div>

            {/* Right WhatsApp Preview (Live Dashboard Data when signed in, non-fabricated workflow overview when signed out) */}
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
                        {isBeeYieldAuthenticated ? 'Synced with BeeYield Dashboard' : activeCard.pillarBadge}
                      </p>
                    </div>
                  </div>
                  {isBeeYieldAuthenticated ? (
                    <button
                      type="button"
                      onClick={() => void fetchLiveDashboardSnapshotReply()}
                      disabled={loadingLiveReply}
                      className="text-[10px] font-mono uppercase px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 text-white/85 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={cn('w-3 h-3', loadingLiveReply && 'animate-spin')} />
                      <span>Sync Live</span>
                    </button>
                  ) : (
                    <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-white/10 text-white/75">
                      Overview
                    </span>
                  )}
                </div>

                {/* Chat Thread */}
                <div className="p-4 space-y-3 min-h-[300px] bg-[#0B141A]">
                  <div className="flex justify-end">
                    <div className="max-w-[84%] rounded-2xl rounded-tr-sm bg-[#005C4B] text-white px-3.5 py-2 text-xs shadow-sm space-y-1">
                      <p>{isBeeYieldAuthenticated ? 'STATUS' : activeCard.promptLabel}</p>
                      <div className="flex items-center justify-end gap-1 text-[10px] text-emerald-200/70">
                        <span>{isBeeYieldAuthenticated ? 'Live query' : 'Workflow'}</span>
                        <CheckCheck className="w-3 h-3 text-sky-300" />
                      </div>
                    </div>
                  </div>

                  {isBeeYieldAuthenticated ? (
                    <div className="flex justify-start">
                      <div className="max-w-[92%] rounded-2xl rounded-tl-sm bg-[#202C33] text-stone-100 px-3.5 py-2.5 text-xs shadow-sm space-y-2 border border-white/5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[#25D366]">
                            Live BeeYield Dashboard Output
                          </span>
                        </div>
                        {loadingLiveReply ? (
                          <div className="flex items-center gap-2 text-stone-300 py-2">
                            <Loader2 className="w-4 h-4 animate-spin text-[#25D366]" />
                            <span>Loading your live apiary, weather &amp; pressure data...</span>
                          </div>
                        ) : liveReply ? (
                          <div className="dark leading-relaxed text-stone-100/95 [&_strong]:text-white">
                            {renderMessagingFormattedText(liveReply)}
                          </div>
                        ) : (
                          <p className="leading-relaxed text-stone-300">
                            Tap <strong>Sync Live</strong> or open your BeeYield WhatsApp Hub to fetch your live Dashboard status.
                          </p>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="flex justify-start">
                      <div className="max-w-[92%] rounded-2xl rounded-tl-sm bg-[#202C33] text-stone-100 px-3.5 py-2.5 text-xs shadow-sm space-y-2 border border-white/5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[#25D366]">
                            {activeCard.summaryTitle}
                          </span>
                        </div>
                        <ul className="space-y-1.5 text-stone-100/95 leading-relaxed">
                          {activeCard.bullets.map((b, idx) => (
                            <li key={idx}>• {b}</li>
                          ))}
                        </ul>
                        <p className="text-[11px] text-emerald-300/85 pt-1">
                          Sign in to your BeeYield Dashboard account below to see your real live hive, weather, and pressure output here.
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                {/* Tappable Pillar Selector */}
                <div className="px-3.5 py-3 bg-[#1F2C34] border-t border-white/10 space-y-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-white/55">
                    Explore all 5 CEBA Pillars in WhatsApp:
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {WORKFLOW_CAPABILITY_CARDS.map((card) => (
                      <button
                        key={card.id}
                        type="button"
                        onClick={() => setActiveCardId(card.id)}
                        className={cn(
                          'px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors cursor-pointer',
                          card.id === activeCardId
                            ? 'bg-[#25D366] text-[#0B1F16]'
                            : 'bg-white/10 text-white/80 hover:bg-white/20'
                        )}
                      >
                        {card.chip}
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
                    Comb Photos, Farm Documents &amp; 10-Second Hive Audio Notes
                  </h3>
                  <p className="text-xs text-emerald-100/85 leading-relaxed">
                    Snap a brood frame with FrameSense, upload lab/harvest PDFs, CSVs, Word or Excel sheets, or send a 10-second hive audio file in WhatsApp—CEBA runs BeeVision, Document Reader &amp; 100–1,000 Hz BeeSound checks with zero extra apps.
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
