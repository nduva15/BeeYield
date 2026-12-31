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
import SEO, { type SEOBreadcrumb, type SEOFaqItem } from '@/components/SEO';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { PageFaqSection } from '@/components/PageFaqSection';
import { Button } from '@/components/ui/button';
import { WhatsAppPhoneConnectCard } from '@/components/beeyield/messaging/WhatsAppPhoneConnectCard';
import { PublicCebaBeeSoundSandbox } from '@/components/beeyield/PublicCebaBeeSoundSandbox';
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
import { trackWhatsAppClick } from '@/lib/analytics';

type WorkflowPreviewCard = {
  id: string;
  pillarBadge: string;
  chip: string;
  promptLabel: string;
  summaryTitle: string;
  bullets: string[];
};

const BREADCRUMBS: SEOBreadcrumb[] = [
  { name: 'Home', path: '/' },
  { name: 'Ceba AI on WhatsApp', path: '/whatsapp' },
];

const WHATSAPP_SCHEMA = {
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  name: 'Ceba AI on WhatsApp',
  applicationCategory: 'BusinessApplication',
  operatingSystem: 'WhatsApp, SMS, Telegram, Web',
  availableLanguage: ['en', 'sw'],
  description:
    'Plain-language beekeeping copilot on WhatsApp in English and Kiswahili (with English, Kiswahili, and Finnish on the BeeYield Web Dashboard) for hive alerts, voice-to-log checklists, orchard spray safety, and HoneyTrace QR harvest workflows.',
  url: 'https://www.beeyield.com/whatsapp',
  offers: {
    '@type': 'Offer',
    price: '0',
    priceCurrency: 'KES',
    availability: 'https://schema.org/InStock',
    url: 'https://www.beeyield.com/whatsapp',
  },
  provider: {
    '@type': 'Organization',
    name: 'BeeYield',
    url: 'https://www.beeyield.com',
  },
};

const WORKFLOW_CAPABILITY_CARDS: WorkflowPreviewCard[] = [
  {
    id: 'pillar1_unified',
    pillarBadge: 'Pillar 1 · Unified Copilot',
    chip: 'Plain-Language Alerts',
    promptLabel: 'STATUS / BRIEF',
    summaryTitle: 'Live BeeYield Dashboard Snapshot',
    bullets: [
      'Reads your real apiary count, active hives, and recorded harvest kg directly from your BeeYield account.',
      'Matches local farm weather, air pressure, wind, and daily bee flight windows in plain language.',
      'Honest offline checks without extra hardware—shows live sensor readings only when sensors are connected and never invents data.',
    ],
  },
  {
    id: 'pillar2_recipes',
    pillarBadge: 'Pillar 2 · Ceba Recipes',
    chip: 'Custom Farm Rules',
    promptLabel: 'Create alert / Co-op share',
    summaryTitle: 'Plain-Language Farm & Co-op Alerts',
    bullets: [
      'Turns your own weather, wind, forage dearth, and colony health thresholds into automatic WhatsApp alerts.',
      'Checks every rule against your live farm weather, daily logs, and connected hive sensors.',
      'Lets cooperative leads share proven alert checklists across partner growers in one tap.',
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
      'Builds your morning apiary checklist and sends advance pre-bloom and spray safety alerts.',
    ],
  },
  {
    id: 'pillar4_watchdog',
    pillarBadge: 'Pillar 4 · Colony Watchdog',
    chip: 'Early Warnings',
    promptLabel: 'Watchdog Check',
    summaryTitle: 'Early Warning Alerts & Hive History',
    bullets: [
      'Listens for subtle hive sound changes and tracks weight shifts, brood temperature dips, and Varroa follow-ups.',
      'Gives clear next steps plus one-tap Full Metrics, Log Inspection, and Call Field Officer buttons.',
    ],
  },
  {
    id: 'pillar5_kitchen',
    pillarBadge: 'Pillar 5 · Ceba Kitchen',
    chip: 'Sensors, QR & M-Pesa',
    promptLabel: 'Sensors / QR / M-Pesa',
    summaryTitle: 'Connected Sensors, Checklists & Harvest Payouts',
    bullets: [
      'Connects your Apisense, PLIP, and remote farm sensors automatically when devices are registered.',
      'Creates HoneyTrace QR honey batch seals, syncs farm inventory records, and prepares M-Pesa payout previews from real harvests.',
    ],
  },
];

const ONBOARDING_STEPS = [
  {
    step: '01',
    title: 'Save Contact or Tap WhatsApp',
    desc: 'Download the Ceba AI Contact Card (.vcf), scan the QR code, or enter your phone number so Ceba AI texts you first across WhatsApp, SMS, or Telegram.',
    icon: MessageCircle,
  },
  {
    step: '02',
    title: 'Sign In or Sign Up via BeeYield',
    desc: 'Sign in or sign up with your BeeYield Dashboard account so Ceba AI links directly to your apiaries, hives, and daily briefings.',
    icon: MapPin,
  },
  {
    step: '03',
    title: '5-Pillar Proactive Field Protection',
    desc: 'Ceba AI listens for subtle hive sound changes and watches hive weight, Varroa follow-ups, pollination blooms, and spray windows—texting you clear next steps before problems hit.',
    icon: BellRing,
  },
];

const PAGE_FAQS: SEOFaqItem[] = [
  {
    question: 'Do I need to install a separate mobile app to use Ceba AI on WhatsApp?',
    answer:
      'No. Ceba AI runs directly inside WhatsApp, SMS, and Telegram. Once linked to your BeeYield Dashboard account, you can message, send voice notes, upload comb photos, and receive plain-language hive alerts in the same chat thread.',
  },
  {
    question: 'What languages does Ceba AI understand on WhatsApp vs the web?',
    answer:
      'Ceba AI on WhatsApp supports English and Kiswahili (EN/SW) for voice-to-log updates, reminders, and apiary status questions. For full desktop and browser workflows, the Ceba AI Web Copilot in BeeYield Dashboard supports English, Kiswahili, and Finnish (EN/SW/FI).',
  },
  {
    question: 'Can I send beehive frame photos or audio recordings directly in WhatsApp?',
    answer:
      'Yes. You can send a brood frame photo for FrameSense v2 and BeeVision v3.0 screening, share a 10-second hive audio clip so BeeSound Edge Acoustics v5.0 (browser runtime v3.0) can screen subtle hive sound changes, or upload PDF, CSV, Word, and Excel harvest files for quick review.',
  },
  {
    question: 'How does Ceba AI protect my private apiary and hive data?',
    answer:
      'Every WhatsApp connection requires a verified BeeYield Dashboard account and phone OTP verification. Team and field-officer permissions keep your apiaries, hive counts, inspection logs, and harvest records private to your farm or cooperative.',
  },
  {
    question: 'Does Ceba AI invent sensor readings if I do not own IoT hardware yet?',
    answer:
      'No. Ceba AI gives honest offline checks without extra hardware—when physical hive sensors are not connected, it tells you plainly and bases your daily briefing on your recorded apiary data, local farm weather, and manual inspection logs.',
  },
  {
    question: 'How do spray safety alerts work for pollination orchards?',
    answer:
      'When you log a pollination placement or crop spray schedule, Ceba AI sends advance warnings 12 hours and 2 hours before planned spraying so crews can protect foraging honey bees.',
  },
  {
    question: 'Can beekeeping cooperatives share alert rules across multiple growers?',
    answer:
      'Yes. Pillar 2 (Ceba Recipes) lets cooperative leads write plain-language alert rules for wind, weather shifts, weight drops, or nectar dearth and share those step-by-step checklists across registered partner apiaries.',
  },
  {
    question: 'What hardware and payout tools connect with Ceba Kitchen?',
    answer:
      'Ceba Kitchen connects registered Apisense, PLIP, and remote farm sensors, links completed harvests to HoneyTrace QR honey batch seals, updates cooperative inventory records, and prepares M-Pesa payout previews from real harvest logs.',
  },
];

const FIVE_PILLAR_MAP = [
  {
    pillar: 'Pillar 1',
    farmerBenefit: 'Plain-language WhatsApp alerts',
    cebaName: 'Unified WhatsApp / SMS / Telegram Copilot',
    icon: MessageCircle,
    summary:
      'One messaging thread synced directly with your BeeYield Dashboard: local farm weather, bee flight windows, satellite forage maps, FrameSense v2 comb vision, harvest ledgers, and pollination schedules.',
    highlight: 'Honest offline checks without extra hardware—zero made-up readings.',
  },
  {
    pillar: 'Pillar 2',
    farmerBenefit: 'Custom farm & co-op alerts',
    cebaName: 'Ceba Recipes & Co-op Sharing',
    icon: Zap,
    summary:
      'Turn plain-language rules into automatic WhatsApp alerts for hive weight drops, sudden weather shifts, early swarming signs, and crop bloom foraging dips.',
    highlight: 'Share proven alert checklists across cooperative growers in 1 tap.',
  },
  {
    pillar: 'Pillar 3',
    farmerBenefit: 'Voice notes & daily checklists',
    cebaName: 'Field Scheduler, Voice-to-Log & Spray Safety',
    icon: CalendarClock,
    summary:
      'Turn English or Kiswahili voice notes into feeding logs, morning checklists, and 12h + 2h orchard spray warnings.',
    highlight: 'Automated pre-bloom placement, mid-bloom checks, and safe spray windows.',
  },
  {
    pillar: 'Pillar 4',
    farmerBenefit: 'Early warning hive watch',
    cebaName: 'Colony & Farm Watchdog + Inspection Memory',
    icon: Radar,
    summary:
      'Listens for subtle hive sound changes, catches brood temperature dips early, and remembers per-hive inspection and Varroa follow-up dates.',
    highlight: 'Includes one-tap Full Metrics, Log Inspection & Call Field Officer buttons.',
  },
  {
    pillar: 'Pillar 5',
    farmerBenefit: 'Step-by-step action checklists',
    cebaName: 'Ceba Kitchen (Sensors, Action Checklists & Payouts)',
    icon: Code2,
    summary:
      'Connect Apisense, PLIP, and remote farm sensors, use step-by-step crop action checklists, and link verified harvests to HoneyTrace QR codes and M-Pesa payouts.',
    highlight: 'Team & field-officer permissions for apiary crews and cooperative leads.',
  },
];

const CAPABILITIES = [
  {
    icon: MessageCircle,
    title: 'Plain-Language WhatsApp Alerts',
    desc: 'Connect WhatsApp, SMS, and Telegram directly to your BeeYield Dashboard for clear daily updates on weather, hives, and harvest records.',
  },
  {
    icon: Zap,
    title: 'Co-op Alert Rules & Checklists',
    desc: 'Trigger clear alerts on hive weight drops, wind shifts, and bloom foraging dips, then share proven rules across cooperative apiaries.',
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
    desc: 'Listens for subtle hive sound changes, tracks Varroa follow-ups, and lets you tap Full Metrics, Log Inspection, or Call Field Officer.',
  },
  {
    icon: Radio,
    title: 'Sensors, QR Traceability & M-Pesa',
    desc: 'Connect remote farm sensors, run step-by-step action checklists, seal HoneyTrace QR honey batches, and prepare M-Pesa payouts.',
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
    <div className="min-h-screen bg-[#FAF8F3] text-stone-900 overflow-x-clip">
      <SEO
        title="Ceba AI on WhatsApp: Apiary Copilot"
        description="Ceba AI by BeeYield, your partner in pollination: WhatsApp hive alerts, EN/SW voice logs, co-op checklists & HoneyTrace QR to M-Pesa harvest tools."
        url="/whatsapp"
        modifiedTime="2026-12-21"
        breadcrumbs={BREADCRUMBS}
        schema={WHATSAPP_SCHEMA}
        faqs={PAGE_FAQS}
      />

      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-emerald-200/70 bg-gradient-to-b from-[#F9F7F2] via-white to-[#F0F7F0] text-neutral-900 pt-10 pb-16 sm:pt-12 sm:pb-20">
        <div className="pointer-events-none absolute -top-24 right-0 w-96 h-96 rounded-full bg-emerald-200/35 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-0 w-96 h-96 rounded-full bg-amber-200/35 blur-3xl" />

        <div className="container mx-auto max-w-6xl px-4 sm:px-6 relative z-10">
          <Breadcrumbs items={BREADCRUMBS} className="mb-6" />

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            {/* Left Pitch */}
            <div className="lg:col-span-6 space-y-6">
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-1.5 text-xs font-bold text-emerald-800 shadow-xs">
                <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                <span>WhatsApp Copilot (EN &amp; SW) · Web Copilot (EN / SW / FI)</span>
              </div>

              <h1 className="text-3xl sm:text-5xl font-bold tracking-tight leading-[1.08] text-neutral-900">
                Ceba AI, right inside{' '}
                <span className="text-beeyield-green">WhatsApp.</span>
              </h1>

              <p data-aeo-summary="true" className="text-base sm:text-lg text-neutral-700 leading-relaxed max-w-xl">
                No dashboards to remember. Save Ceba AI to your phone contacts like a trusted
                agronomist to receive plain-language hive alerts in English &amp; Kiswahili,
                voice-to-log checklists, shared co-op rules, and HoneyTrace QR-to-M-Pesa updates
                straight in WhatsApp (with Finnish also supported on the Ceba AI Web Copilot).
              </p>

              <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 pt-1">
                {isBeeYieldAuthenticated ? (
                  <>
                    <Button
                      size="lg"
                      className="h-12 w-full sm:w-auto sm:min-w-[200px] rounded-full bg-beeyield-green hover:bg-beeyield-green-dark text-white font-bold shadow-md"
                      asChild
                    >
                      <a href="#get-ceba-whatsapp">
                        <MessageCircle className="w-4 h-4" />
                        <span>Connect My WhatsApp</span>
                        <ArrowRight className="w-4 h-4" />
                      </a>
                    </Button>

                    <Button
                      type="button"
                      size="lg"
                      variant="outline"
                      onClick={() => navigate(whatsappReturnTo)}
                      className="h-12 w-full sm:w-auto sm:min-w-[200px] rounded-full border-emerald-300 bg-white hover:bg-emerald-50 text-emerald-900 font-semibold"
                    >
                      <Bot className="w-4 h-4 text-beeyield-green" />
                      <span>Open WhatsApp Hub</span>
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      type="button"
                      size="lg"
                      onClick={() => {
                        trackWhatsAppClick('whatsapp_onboarding_signin');
                        navigate(`/beeyield-login?returnTo=${whatsappReturnToQuery}`);
                      }}
                      className="h-12 w-full sm:w-auto sm:min-w-[200px] rounded-full bg-beeyield-green hover:bg-beeyield-green-dark text-white font-bold shadow-md"
                    >
                      <LogIn className="w-4 h-4" />
                      <span>Sign In to BeeYield</span>
                      <ArrowRight className="w-4 h-4" />
                    </Button>

                    <Button
                      type="button"
                      size="lg"
                      variant="outline"
                      onClick={() => navigate(`/beeyield-login?mode=register&returnTo=${whatsappReturnToQuery}`)}
                      className="h-12 w-full sm:w-auto sm:min-w-[200px] rounded-full border-neutral-300 bg-white hover:bg-neutral-50 text-neutral-900 font-semibold"
                    >
                      <UserPlus className="w-4 h-4 text-beeyield-green" />
                      <span>Sign Up for BeeYield</span>
                    </Button>
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs sm:text-sm text-neutral-700 font-medium pt-1">
                <span>✓ WhatsApp, SMS &amp; Telegram</span>
                <span>✓ Comb Photos, Documents &amp; 10s Hive Audio</span>
                <span>✓ Works Offline or With Apisense &amp; PLIP Sensors</span>
              </div>
            </div>

            {/* Right Column: Live Dashboard Thread (Signed In) OR Zero-Auth Interactive Sandbox (Signed Out) */}
            <div className="lg:col-span-6">
              {!isBeeYieldAuthenticated ? (
                <PublicCebaBeeSoundSandbox surface="whatsapp_page" defaultTab="chat" />
              ) : (
              <div className="max-w-md mx-auto rounded-[2rem] border border-emerald-200 bg-white shadow-xl overflow-hidden">
                {/* WhatsApp Top Bar */}
                <div className="px-4 py-3 bg-emerald-50 flex items-center justify-between border-b border-emerald-200/80">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-full bg-beeyield-green text-white font-extrabold text-xs flex items-center justify-center shadow-xs">
                      BY
                    </div>
                    <div>
                      <p className="text-sm font-bold text-neutral-900 leading-tight flex items-center gap-1.5">
                        <span>Ceba AI (BeeYield)</span>
                        <span className="inline-block w-2 h-2 rounded-full bg-[#25D366]" />
                      </p>
                      <p className="text-[11px] text-emerald-800 font-medium">
                        {isBeeYieldAuthenticated ? 'Synced with BeeYield Dashboard' : activeCard.pillarBadge}
                      </p>
                    </div>
                  </div>
                  {isBeeYieldAuthenticated ? (
                    <button
                      type="button"
                      onClick={() => void fetchLiveDashboardSnapshotReply()}
                      disabled={loadingLiveReply}
                      className="text-[11px] font-mono uppercase px-2.5 py-1 rounded-full bg-white border border-emerald-200 hover:bg-emerald-100 text-emerald-900 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={cn('w-3 h-3', loadingLiveReply && 'animate-spin')} />
                      <span>Sync Live</span>
                    </button>
                  ) : (
                    <span className="text-[11px] font-mono uppercase px-2.5 py-0.5 rounded-full bg-white border border-emerald-200 text-emerald-800">
                      Overview
                    </span>
                  )}
                </div>

                {/* Chat Thread */}
                <div className="p-4 space-y-3 min-h-[290px] bg-[#EFEAE2]/60">
                  <div className="flex justify-end">
                    <div className="max-w-[84%] rounded-2xl rounded-tr-sm bg-[#D9FDD3] border border-emerald-200 text-neutral-900 px-3.5 py-2 text-xs sm:text-sm shadow-xs space-y-1">
                      <p className="font-medium">{isBeeYieldAuthenticated ? 'STATUS' : activeCard.promptLabel}</p>
                      <div className="flex items-center justify-end gap-1 text-[10px] text-emerald-800/80">
                        <span>{isBeeYieldAuthenticated ? 'Live query' : 'Workflow'}</span>
                        <CheckCheck className="w-3 h-3 text-sky-600" />
                      </div>
                    </div>
                  </div>

                  {isBeeYieldAuthenticated ? (
                    <div className="flex justify-start">
                      <div className="max-w-[94%] rounded-2xl rounded-tl-sm bg-white text-neutral-900 px-3.5 py-2.5 text-xs sm:text-sm shadow-xs space-y-2 border border-neutral-200">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-beeyield-green">
                            Live BeeYield Dashboard Output
                          </span>
                        </div>
                        {loadingLiveReply ? (
                          <div className="flex items-center gap-2 text-neutral-600 py-2">
                            <Loader2 className="w-4 h-4 animate-spin text-beeyield-green" />
                            <span>Loading your live apiary, weather &amp; pressure data...</span>
                          </div>
                        ) : liveReply ? (
                          <div className="leading-relaxed text-neutral-800 [&_strong]:text-neutral-900">
                            {renderMessagingFormattedText(liveReply)}
                          </div>
                        ) : (
                          <p className="leading-relaxed text-neutral-700">
                            Tap <strong>Sync Live</strong> or open your BeeYield WhatsApp Hub to fetch your live Dashboard status.
                          </p>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="flex justify-start">
                      <div className="max-w-[94%] rounded-2xl rounded-tl-sm bg-white text-neutral-900 px-3.5 py-2.5 text-xs sm:text-sm shadow-xs space-y-2 border border-neutral-200">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-beeyield-green">
                            {activeCard.summaryTitle}
                          </span>
                        </div>
                        <ul className="space-y-1.5 text-neutral-700 leading-relaxed">
                          {activeCard.bullets.map((b, idx) => (
                            <li key={idx}>• {b}</li>
                          ))}
                        </ul>
                        <p className="text-[11px] text-emerald-800 font-medium pt-1">
                          Sign in to your BeeYield Dashboard account below to see your real live hive, weather, and pressure output here.
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                {/* Tappable Pillar Selector */}
                <div className="px-3.5 py-3 bg-[#F9F7F2] border-t border-neutral-200 space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-600">
                    Explore all 5 Ceba Pillars in WhatsApp:
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {WORKFLOW_CAPABILITY_CARDS.map((card) => (
                      <button
                        key={card.id}
                        type="button"
                        onClick={() => setActiveCardId(card.id)}
                        className={cn(
                          'px-3 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer border',
                          card.id === activeCardId
                            ? 'bg-beeyield-green text-white border-beeyield-green shadow-xs'
                            : 'bg-white text-neutral-700 border-neutral-200 hover:border-emerald-300 hover:bg-emerald-50'
                        )}
                      >
                        {card.chip}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Main Acquisition: Zero-Auth WhatsApp Phone Start First, Optional Dashboard Auth Below */}
      <section id="get-ceba-whatsapp" className="py-14 sm:py-16">
        <div className="container mx-auto max-w-5xl px-4 sm:px-6 space-y-10">
          <WhatsAppPhoneConnectCard
            isAuthenticated={isBeeYieldAuthenticated}
            initialPhone={String(
              beeyieldUser?.user_metadata?.whatsapp_phone ||
                beeyieldUser?.user_metadata?.phone ||
                '',
            )}
          />

          {!isBeeYieldAuthenticated && (
            <div className="rounded-3xl border border-emerald-200/80 bg-white p-6 sm:p-8 shadow-sm grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              <div className="lg:col-span-5 space-y-4">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-[11px] font-bold text-emerald-800">
                  <Sparkles className="w-3.5 h-3.5 text-[#075E54]" />
                  <span>Optional: Sync Private Hives &amp; 7:00 AM Briefings</span>
                </div>
                <h2 className="text-2xl font-bold tracking-tight text-stone-900">
                  Already have a BeeYield Dashboard or want full hive sync?
                </h2>
                <p className="text-sm text-stone-600 leading-relaxed">
                  Sign in or create a free <strong>BeeYield Dashboard</strong> account to link your apiaries, hourly datapoints, and automated 7:00 AM EAT morning briefings.
                </p>
                <div className="rounded-2xl border border-stone-200 bg-[#FAF8F3] p-4 space-y-2 text-sm text-stone-700">
                  <p className="font-bold text-stone-900">Included with a free Dashboard account:</p>
                  <ul className="space-y-1.5 text-stone-600">
                    <li>• Personal 1-tap <code className="font-mono font-bold text-emerald-800">CONNECT</code> link &amp; QR code</li>
                    <li>• WhatsApp phone number OTP verification &amp; 7 AM daily briefings</li>
                    <li>• Full 5-pillar Ceba AI chat, comb scans &amp; hive hourly reports</li>
                  </ul>
                </div>
                <div className="flex flex-col sm:flex-row gap-3 pt-1">
                  <Button
                    type="button"
                    size="lg"
                    onClick={() => navigate(`/beeyield-login?returnTo=${whatsappReturnToQuery}`)}
                    className="h-12 w-full sm:w-auto sm:flex-1 bg-beeyield-green hover:bg-beeyield-green-dark text-white font-bold"
                  >
                    <LogIn className="w-4 h-4" />
                    <span>Open Sign In</span>
                  </Button>
                  <Button
                    type="button"
                    size="lg"
                    variant="outline"
                    onClick={() => navigate(`/beeyield-login?mode=register&returnTo=${whatsappReturnToQuery}`)}
                    className="h-12 w-full sm:w-auto sm:flex-1 border-stone-300 bg-white hover:bg-stone-50 text-stone-900 font-bold"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>Open Sign Up</span>
                  </Button>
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

          {/* 3-Step Farmer Onboarding Flow */}
          <div className="space-y-4">
            <div className="text-center space-y-1">
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                How Farmers Get Ceba AI
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-stone-900">
                From phone contact to 5-pillar hive protection in 30 seconds
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {ONBOARDING_STEPS.map((item) => {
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

          {/* 5-Pillar Farmer-First Feature Map */}
          <div className="space-y-5 pt-2">
            <div className="text-center space-y-1.5">
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                5 Pillars of Ceba AI on WhatsApp
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-stone-900">
                Five practical ways Ceba AI protects your hives in plain language
              </h2>
              <p className="text-sm text-stone-600 max-w-2xl mx-auto">
                Everything you need—from daily plain-language alerts and voice-to-log checklists to shared co-op warnings and harvest payouts—built for East African beekeepers, growers, and honey cooperatives.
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
                        <span className="text-[11px] font-medium text-stone-500">
                          {item.farmerBenefit}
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
              <div className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50 to-amber-50/70 text-neutral-900 p-5 shadow-xs flex flex-col justify-between gap-3">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2.5 py-0.5 rounded-full bg-white border border-emerald-200 text-emerald-800 text-[10px] font-bold uppercase tracking-wider">
                      Field-Ready Checks
                    </span>
                    <Camera className="w-4 h-4 text-amber-600" />
                  </div>
                  <h3 className="text-base font-bold leading-snug text-neutral-900">
                    Comb Photos, Farm Documents &amp; 10-Second Hive Audio Notes
                  </h3>
                  <p className="text-sm text-neutral-700 leading-relaxed">
                    Snap a brood frame with FrameSense v2, upload lab or harvest PDFs, CSVs, Word or Excel sheets, or send a 10-second hive audio note in WhatsApp. Ceba AI runs BeeVision v3.0 photo screening, document review, and BeeSound Edge Acoustics v5.0 checks—always paired with COLOSS BEEBOOK field confirmation.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-4">
                  <button
                    type="button"
                    onClick={() => navigate('/beeyield-dashboard?tab=whatsapp')}
                    className="inline-flex items-center gap-1.5 text-sm font-bold text-beeyield-green hover:underline cursor-pointer"
                  >
                    <span>Try all 5 Pillars in Dashboard</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <Link
                    to="/technology"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-neutral-700 hover:text-beeyield-green hover:underline"
                  >
                    <span>BeeYield IoT &amp; Bee Health AI Stack</span>
                  </Link>
                </div>
              </div>
            </div>
          </div>

          {/* Capabilities Grid */}
          <div className="space-y-4 pt-2">
            <div className="text-center space-y-1">
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                What Ceba AI Delivers on WhatsApp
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
          <div className="rounded-3xl bg-gradient-to-br from-emerald-50 via-white to-amber-50/70 border border-emerald-200 text-neutral-900 p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-5 shadow-sm">
            <div className="space-y-1.5 max-w-2xl">
              <h3 className="text-lg sm:text-xl font-bold text-neutral-900">
                {isBeeYieldAuthenticated
                  ? 'Manage Ceba AI WhatsApp inside your BeeYield Dashboard'
                  : 'Use your BeeYield Dashboard account for Ceba AI WhatsApp'}
              </h3>
              <p className="text-sm text-neutral-700 leading-relaxed">
                Sign in or create your BeeYield Dashboard account to generate your 1-tap <code className="font-mono font-bold text-beeyield-green">CONNECT</code> link, set up Co-op alert checklists, schedule pollination and spray warnings, and connect your farm sensors and harvest records.
              </p>
            </div>
            {isBeeYieldAuthenticated ? (
              <Button
                type="button"
                size="lg"
                onClick={() => navigate(whatsappReturnTo)}
                className="h-12 w-full sm:w-auto sm:min-w-[200px] rounded-full bg-beeyield-green hover:bg-beeyield-green-dark text-white font-bold shrink-0"
              >
                <span>Open WhatsApp Hub</span>
                <ArrowRight className="w-4 h-4" />
              </Button>
            ) : (
              <div className="flex flex-col sm:flex-row gap-3 w-full lg:w-auto shrink-0">
                <Button
                  type="button"
                  size="lg"
                  onClick={() => navigate(`/beeyield-login?returnTo=${whatsappReturnToQuery}`)}
                  className="h-12 w-full sm:w-auto sm:min-w-[200px] rounded-full bg-beeyield-green hover:bg-beeyield-green-dark text-white font-bold"
                >
                  <LogIn className="w-4 h-4" />
                  <span>Sign In to BeeYield</span>
                </Button>
                <Button
                  type="button"
                  size="lg"
                  variant="outline"
                  onClick={() => navigate(`/beeyield-login?mode=register&returnTo=${whatsappReturnToQuery}`)}
                  className="h-12 w-full sm:w-auto sm:min-w-[200px] rounded-full border-neutral-300 bg-white hover:bg-neutral-50 text-neutral-900 font-bold"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>Create Account</span>
                </Button>
              </div>
            )}
          </div>

          {/* Contextual Public Resources Strip */}
          <div className="flex flex-wrap items-center justify-center gap-3 text-xs sm:text-sm font-semibold text-neutral-700 pt-2">
            <Link to="/diseases" className="rounded-full border border-neutral-200 bg-white px-4 py-2 hover:border-beeyield-green hover:text-beeyield-green transition-colors">
              Bee Diseases &amp; Organic IPM Guides →
            </Link>
            <Link to="/precision-pollination" className="rounded-full border border-neutral-200 bg-white px-4 py-2 hover:border-beeyield-green hover:text-beeyield-green transition-colors">
              Frames-Per-Acre Precision Pollination →
            </Link>
            <Link to="/blogs/multimodal-ai-whatsapp-copilots-reducing-kenya-colony-losses" className="rounded-full border border-neutral-200 bg-white px-4 py-2 hover:border-beeyield-green hover:text-beeyield-green transition-colors">
              AI &amp; WhatsApp Copilots Cutting Kenya Colony Losses →
            </Link>
          </div>
        </div>
      </section>

      <PageFaqSection
        id="faq"
        heading="Ceba AI on WhatsApp FAQs"
        subheading="How WhatsApp onboarding, voice notes, sensor links, and orchard spray alerts work."
        faqs={PAGE_FAQS}
        className="bg-[#F9F7F2] border-t border-emerald-200/60"
      />
    </div>
  );
};

export default WhatsAppOnboarding;
