import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import QRCode from 'qrcode';
import {
  Check,
  ContactRound,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  Lock,
  LogIn,
  MessageCircle,
  Phone,
  QrCode,
  Send,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import {
  confirmWhatsAppVerification,
  createWhatsAppConnectLink,
  getWhatsAppPublicInfo,
  getWhatsAppVCardUrl,
  requestWhatsAppVerification,
  startWhatsAppOnPhone,
  type WhatsAppConnectLinkResponse,
  type WhatsAppPublicInfo,
} from '@/services/whatsappService';
import {
  trackWhatsAppClick,
  trackWhatsAppLinked,
  trackWhatsAppPublicStart,
} from '@/lib/analytics';

export interface WhatsAppPhoneConnectCardProps {
  isAuthenticated?: boolean;
  onRequestVerification?: (phone: string) => Promise<string | null>;
  initialPhone?: string | null;
  className?: string;
}

export const WhatsAppPhoneConnectCard: React.FC<WhatsAppPhoneConnectCardProps> = ({
  isAuthenticated = false,
  onRequestVerification,
  initialPhone = '',
  className,
}) => {
  const [publicInfo, setPublicInfo] = useState<WhatsAppPublicInfo | null>(null);
  const [connectLink, setConnectLink] = useState<WhatsAppConnectLinkResponse | null>(null);
  const [loadingLink, setLoadingLink] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedLink, setCopiedLink] = useState(false);

  const [phoneInput, setPhoneInput] = useState(initialPhone || '');
  const [guestCounty, setGuestCounty] = useState('');
  const [guestLang, setGuestLang] = useState<'en' | 'sw'>('en');
  const [guestStartResult, setGuestStartResult] = useState<{ phone: string; waMeUrl: string } | null>(null);
  const [sendingStart, setSendingStart] = useState(false);
  const [authOtpPreview, setAuthOtpPreview] = useState<string | null>(null);
  const [otpRequested, setOtpRequested] = useState(false);
  const [otpCodeInput, setOtpCodeInput] = useState('');
  const [confirmingOtp, setConfirmingOtp] = useState(false);
  const [otpVerified, setOtpVerified] = useState(false);
  const whatsappReturnToQuery = encodeURIComponent('/beeyield-dashboard?tab=whatsapp');

  const handleGuestPublicStart = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPhone = phoneInput.trim();
    if (!cleanPhone) {
      toast.error('Enter your WhatsApp number (e.g. 0712 345 678)');
      return;
    }
    setSendingStart(true);
    try {
      const res = await startWhatsAppOnPhone({
        phone: cleanPhone,
        county: guestCounty.trim() || undefined,
        language: guestLang,
      });
      setGuestStartResult({ phone: res.phone_e164, waMeUrl: res.wa_me_url });
      trackWhatsAppPublicStart({
        surface: 'whatsapp_connect_card',
        language: guestLang,
        countryPrefix: res.phone_e164.slice(0, 4),
        deliveryStatus: res.delivery?.status || 'sent',
      });
      toast.success(`WhatsApp starter triggered for ${res.phone_e164}!`);
    } catch (err: any) {
      toast.error(err?.message || 'Could not trigger WhatsApp starter. Tap Open WhatsApp directly.');
    } finally {
      setSendingStart(false);
    }
  };

  const handleConfirmOtp = async () => {
    const cleanCode = otpCodeInput.trim();
    if (cleanCode.length < 6) {
      toast.error('Enter the 6-digit verification code sent to your WhatsApp.');
      return;
    }
    setConfirmingOtp(true);
    try {
      await confirmWhatsAppVerification(cleanCode);
      setOtpVerified(true);
      trackWhatsAppLinked({ method: 'otp', surface: 'whatsapp_connect_card' });
      toast.success('WhatsApp number verified & linked to your BeeYield Dashboard!');
    } catch (err: any) {
      toast.error(err?.message || 'Verification code invalid or expired.');
    } finally {
      setConfirmingOtp(false);
    }
  };

  useEffect(() => {
    if (initialPhone && !phoneInput) {
      setPhoneInput(initialPhone);
    }
  }, [initialPhone, phoneInput]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const info = await getWhatsAppPublicInfo();
        if (active) setPublicInfo(info);
      } catch {
        // Fallback smoothly if offline
      }
      if (isAuthenticated) {
        if (active) setLoadingLink(true);
        try {
          const link = await createWhatsAppConnectLink();
          if (active) setConnectLink(link);
        } catch {
          // Authenticated token optional
        } finally {
          if (active) setLoadingLink(false);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [isAuthenticated]);

  const activeWaUrl =
    connectLink?.wa_me_url ||
    publicInfo?.wa_me_url ||
    `https://wa.me/?text=${encodeURIComponent('Hi CEBA, connect my apiary')}`;

  useEffect(() => {
    let cancelled = false;
    void QRCode.toDataURL(activeWaUrl, {
      width: 240,
      margin: 2,
      color: { dark: '#12261E', light: '#FFFFFF' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [activeWaUrl]);

  const handleGenerateFreshToken = async () => {
    if (!isAuthenticated) return;
    setLoadingLink(true);
    try {
      const link = await createWhatsAppConnectLink();
      setConnectLink(link);
      toast.success('Generated a fresh 1-tap WhatsApp connect link');
    } catch {
      toast.error('Could not generate connect link right now');
    } finally {
      setLoadingLink(false);
    }
  };

  const handleCopyUrl = () => {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return;
    void navigator.clipboard.writeText(activeWaUrl).then(() => {
      setCopiedLink(true);
      toast.success('WhatsApp connect link copied');
      setTimeout(() => setCopiedLink(false), 2000);
    });
  };

  const handleDownloadQrPng = () => {
    if (!qrDataUrl) return;
    const a = document.createElement('a');
    a.href = qrDataUrl;
    a.download = 'CEBA-AI-WhatsApp-QR.png';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleRequestCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated) return;
    const cleaned = phoneInput.trim();
    if (!cleaned) {
      toast.error('Enter your WhatsApp phone number');
      return;
    }
    setSendingStart(true);
    setAuthOtpPreview(null);
    try {
      if (onRequestVerification) {
        const dryCode = await onRequestVerification(cleaned);
        setAuthOtpPreview(dryCode);
      } else {
        const res = await requestWhatsAppVerification(cleaned);
        setAuthOtpPreview(res.dry_run_code || null);
        toast.success(`Verification code prepared for ${res.phone_e164 || cleaned}`);
      }
    } catch (err: any) {
      const msg =
        err?.responseBody?.error ||
        err?.message ||
        'Could not send WhatsApp verification code';
      toast.error(msg);
    } finally {
      setSendingStart(false);
    }
  };

  const botNumber = connectLink?.bot_phone_e164 || publicInfo?.bot_phone_e164;
  const isLiveProvider = Boolean(
    (connectLink?.provider_status || publicInfo?.provider_status)?.configured
  );

  return (
    <div
      className={cn(
        'rounded-2xl border border-emerald-200/80 dark:border-emerald-800/60 bg-gradient-to-br from-[#F4FAF6] via-card to-card dark:from-emerald-950/25 p-5 sm:p-6 shadow-xs space-y-5',
        className
      )}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100/90 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/60 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
            <Sparkles className="w-3 h-3 text-amber-500" />
            <span>Poke-Style Zero-App Phone Setup</span>
          </div>
          <h3 className="text-lg font-bold tracking-tight text-foreground">
            Get CEBA AI on Your Phone (WhatsApp Only)
          </h3>
          <p className="text-xs text-muted-foreground max-w-2xl">
            Save CEBA as a phone contact, scan the QR code, or have CEBA message your WhatsApp first.
            {botNumber ? ` Official CEBA number: ${botNumber}.` : ''}
          </p>
        </div>

        <span
          className={cn(
            'inline-flex items-center gap-1.5 self-start sm:self-center rounded-full border px-3 py-1 text-xs font-semibold shrink-0',
            isLiveProvider
              ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-700'
              : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-700'
          )}
        >
          <span
            className={cn(
              'w-2 h-2 rounded-full',
              isLiveProvider ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'
            )}
          />
          <span>{isLiveProvider ? 'WhatsApp Cloud Live' : 'Sandbox / Dry-Run Mode'}</span>
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left: Scannable QR + 1-Tap Deep Link + Save Contact Card (.vcf) */}
        <div className="lg:col-span-6 rounded-2xl border border-border bg-card p-4 sm:p-5 flex flex-col sm:flex-row items-center gap-5">
          <div className="flex flex-col items-center gap-2 shrink-0">
            <div className="w-36 h-36 sm:w-40 sm:h-40 rounded-2xl border border-stone-200 bg-white p-2 flex items-center justify-center shadow-xs">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt="Scan to open CEBA AI in WhatsApp"
                  className="w-full h-full object-contain"
                />
              ) : (
                <QrCode className="w-10 h-10 text-stone-400 animate-pulse" />
              )}
            </div>
            <button
              type="button"
              onClick={handleDownloadQrPng}
              disabled={!qrDataUrl}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3 h-3" />
              <span>Download Field QR</span>
            </button>
          </div>

          <div className="flex-1 w-full space-y-3">
            <div className="space-y-1">
              <h4 className="text-sm font-bold text-foreground">
                1. Save Contact &amp; Tap to Chat
              </h4>
              <p className="text-xs text-muted-foreground leading-relaxed">
                {connectLink?.token
                  ? 'Your personal 1-tap connect code is embedded below—send the prefilled message on WhatsApp to link instantly.'
                  : 'Scan with your phone camera or tap below to open CEBA directly in WhatsApp.'}
              </p>
            </div>

            {connectLink?.token && (
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/30 px-3 py-2 flex items-center justify-between gap-2">
                <div className="text-xs">
                  <span className="text-muted-foreground">Magic code: </span>
                  <code className="font-mono font-bold text-emerald-800 dark:text-emerald-300">
                    CONNECT {connectLink.token}
                  </code>
                </div>
                <button
                  type="button"
                  onClick={handleGenerateFreshToken}
                  disabled={loadingLink}
                  className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer shrink-0"
                >
                  {loadingLink ? 'Refreshing...' : 'New code'}
                </button>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <a
                href={activeWaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="h-9 px-3.5 rounded-xl bg-[#25D366] hover:bg-[#1ebe5c] text-[#0B1F16] font-bold text-xs inline-flex items-center gap-1.5 shadow-xs transition-colors"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Open in WhatsApp</span>
                <ExternalLink className="w-3 h-3 opacity-80" />
              </a>

              <a
                href={getWhatsAppVCardUrl()}
                download="CEBA-AI-BeeYield.vcf"
                className="h-9 px-3.5 rounded-xl border border-border bg-background hover:bg-muted text-foreground font-semibold text-xs inline-flex items-center gap-1.5 transition-colors"
              >
                <ContactRound className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>Save Contact (.vcf)</span>
              </a>

              <button
                type="button"
                onClick={handleCopyUrl}
                className="h-9 px-3 rounded-xl border border-border bg-background hover:bg-muted text-muted-foreground hover:text-foreground text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedLink ? 'Copied' : 'Copy Link'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Right: Zero-Auth Poke-Style WhatsApp Start (Guest) OR Inline 6-Digit OTP Verification (Authenticated) */}
        {!isAuthenticated ? (
          <form
            onSubmit={handleGuestPublicStart}
            className="lg:col-span-6 rounded-2xl border border-border bg-card p-4 sm:p-5 flex flex-col justify-between gap-3.5"
          >
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-bold text-foreground flex items-center gap-1.5">
                  <Phone className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>2. Start Free on Your Phone Now (No App or Login)</span>
                </h4>
                <div className="inline-flex rounded-lg border border-border p-0.5 text-[10px] font-bold">
                  {(['en', 'sw'] as const).map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => setGuestLang(code)}
                      className={cn(
                        'px-2 py-0.5 rounded-md cursor-pointer',
                        guestLang === code ? 'bg-beeyield-green text-white' : 'text-muted-foreground'
                      )}
                    >
                      {code === 'en' ? 'EN' : 'SW'}
                    </button>
                  ))}
                </div>
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Enter your Kenyan WhatsApp number to message Ceba AI immediately, drop a GPS pin, or send a comb photo/10s buzz.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="tel"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder="0712 345 678 or +254..."
                className="w-full h-10 px-3.5 rounded-xl border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
              <input
                type="text"
                value={guestCounty}
                onChange={(e) => setGuestCounty(e.target.value)}
                placeholder="County (optional, e.g. Makueni)"
                className="w-full h-10 px-3.5 rounded-xl border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
            </div>

            {guestStartResult ? (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 space-y-2 text-xs text-emerald-950">
                <p className="font-bold">Starter ready for {guestStartResult.phone}!</p>
                <div className="flex flex-wrap gap-2">
                  <a
                    href={guestStartResult.waMeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => trackWhatsAppClick('connect_card_guest_open_wa')}
                    className="h-9 px-3.5 rounded-xl bg-[#25D366] hover:bg-[#1FB858] text-white text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>Open WhatsApp Chat</span>
                  </a>
                  <Link
                    to={`/beeyield-login?mode=register&phone=${encodeURIComponent(guestStartResult.phone)}&returnTo=${whatsappReturnToQuery}`}
                    className="h-9 px-3.5 rounded-xl border border-emerald-300 bg-white text-emerald-900 text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Claim Free Dashboard</span>
                  </Link>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="submit"
                  disabled={sendingStart || !phoneInput.trim()}
                  className="h-10 px-4 rounded-xl bg-[#25D366] hover:bg-[#1FB858] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {sendingStart ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  <span>Message Me on WhatsApp</span>
                </button>
                <Link
                  to={`/beeyield-login?returnTo=${whatsappReturnToQuery}`}
                  className="text-xs font-bold text-beeyield-green hover:underline inline-flex items-center gap-1"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Already have a Dashboard? Sign In</span>
                </Link>
              </div>
            )}
          </form>
        ) : (
          <form
            onSubmit={async (e) => {
              await handleRequestCode(e);
              setOtpRequested(true);
            }}
            className="lg:col-span-6 rounded-2xl border border-border bg-card p-4 sm:p-5 flex flex-col justify-between gap-3.5"
          >
            <div className="space-y-1">
              <h4 className="text-sm font-bold text-foreground flex items-center gap-1.5">
                <Phone className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>2. Verify Your WhatsApp Number</span>
              </h4>
              <p className="text-xs text-muted-foreground">
                Enter your WhatsApp number to receive a 6-digit verification code and confirm it right here.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-2.5">
              <input
                type="tel"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder="+254 712 345 678 or 0712 345 678"
                className="w-full h-10 px-3.5 rounded-xl border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-muted-foreground">
                Or reply <code className="font-mono font-bold">VERIFY</code> from WhatsApp
              </span>

              <button
                type="submit"
                disabled={sendingStart || !phoneInput.trim()}
                className="h-10 px-4 rounded-xl bg-[#12261E] hover:bg-[#1B9157] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
              >
                {sendingStart ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                <span>Send Code to WhatsApp</span>
              </button>
            </div>

            {authOtpPreview && (
              <div className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 p-2.5 text-xs text-amber-900 dark:text-amber-200">
                Sandbox/Dry-Run verification code: <strong className="font-mono">{authOtpPreview}</strong>
              </div>
            )}

            {/* Inline 6-Digit OTP Confirmation Input (Fixed missing UI!) */}
            {otpVerified ? (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-2.5 text-xs font-bold text-emerald-900 flex items-center gap-1.5">
                <Check className="w-4 h-4 text-beeyield-green" />
                <span>WhatsApp number verified &amp; synced for 7:00 AM EAT briefings!</span>
              </div>
            ) : (otpRequested || Boolean(authOtpPreview)) && (
              <div className="pt-2 border-t border-border space-y-2">
                <label className="text-[11px] font-bold text-foreground block">
                  Enter 6-Digit WhatsApp Code
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={8}
                    value={otpCodeInput}
                    onChange={(e) => setOtpCodeInput(e.target.value)}
                    placeholder="6-digit code"
                    className="flex-1 h-9 px-3 rounded-xl border border-border bg-background text-sm font-mono tracking-widest"
                  />
                  <button
                    type="button"
                    disabled={confirmingOtp || otpCodeInput.trim().length < 6}
                    onClick={() => void handleConfirmOtp()}
                    className="h-9 px-4 rounded-xl bg-beeyield-green hover:bg-beeyield-green-dark text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    {confirmingOtp ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                    <span>Verify Code</span>
                  </button>
                </div>
              </div>
            )}
          </form>
        )}
      </div>
    </div>
  );
};

export default WhatsAppPhoneConnectCard;
