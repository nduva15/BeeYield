import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  ContactRound,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  MessageCircle,
  Phone,
  QrCode,
  Send,
  Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import {
  createWhatsAppConnectLink,
  getWhatsAppPublicInfo,
  getWhatsAppVCardUrl,
  startWhatsAppOnPhone,
  type WhatsAppConnectLinkResponse,
  type WhatsAppLanguage,
  type WhatsAppPublicInfo,
  type WhatsAppPublicStartResponse,
} from '@/services/whatsappService';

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
  const [nameInput, setNameInput] = useState('');
  const [countyInput, setCountyInput] = useState('');
  const [langInput, setLangInput] = useState<WhatsAppLanguage>('auto');
  const [sendingStart, setSendingStart] = useState(false);
  const [startResult, setStartResult] = useState<WhatsAppPublicStartResponse | null>(null);
  const [authOtpPreview, setAuthOtpPreview] = useState<string | null>(null);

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

  const handleTextMeFirst = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = phoneInput.trim();
    if (!cleaned) {
      toast.error('Enter your WhatsApp phone number');
      return;
    }
    setSendingStart(true);
    setStartResult(null);
    setAuthOtpPreview(null);
    try {
      if (isAuthenticated && onRequestVerification) {
        const dryCode = await onRequestVerification(cleaned);
        setAuthOtpPreview(dryCode);
      } else {
        const res = await startWhatsAppOnPhone({
          phone: cleaned,
          name: nameInput.trim() || undefined,
          county: countyInput.trim() || undefined,
          language: langInput,
        });
        setStartResult(res);
        toast.success(
          res.delivery?.sent
            ? `CEBA just texted ${res.phone_e164} on WhatsApp!`
            : `WhatsApp welcome prepared for ${res.phone_e164}`
        );
      }
    } catch (err: any) {
      const msg =
        err?.responseBody?.error ||
        err?.message ||
        'Could not send WhatsApp starter message';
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

        {/* Right: "Have CEBA Text Me First" Phone Form */}
        <form
          onSubmit={handleTextMeFirst}
          className="lg:col-span-6 rounded-2xl border border-border bg-card p-4 sm:p-5 flex flex-col justify-between gap-3.5"
        >
          <div className="space-y-1">
            <h4 className="text-sm font-bold text-foreground flex items-center gap-1.5">
              <Phone className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>2. Have CEBA Text Your WhatsApp First</span>
            </h4>
            <p className="text-xs text-muted-foreground">
              {isAuthenticated
                ? 'Enter your WhatsApp number to receive a 6-digit verification code on your phone.'
                : 'Enter your phone number and CEBA will start the WhatsApp conversation like a human assistant.'}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className={cn(!isAuthenticated ? 'sm:col-span-2' : 'sm:col-span-2')}>
              <input
                type="tel"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder="+254 712 345 678 or 0712 345 678"
                className="w-full h-10 px-3.5 rounded-xl border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
            </div>

            {!isAuthenticated && (
              <>
                <input
                  type="text"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  placeholder="Your name (optional)"
                  className="h-9 px-3 rounded-xl border border-border bg-background text-xs text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
                <input
                  type="text"
                  value={countyInput}
                  onChange={(e) => setCountyInput(e.target.value)}
                  placeholder="County / Town (e.g. Kibwezi)"
                  className="h-9 px-3 rounded-xl border border-border bg-background text-xs text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            {!isAuthenticated ? (
              <div className="flex items-center gap-1 rounded-xl border border-border bg-muted/40 p-1">
                {(
                  [
                    { id: 'auto', label: 'Auto' },
                    { id: 'en', label: 'English' },
                    { id: 'sw', label: 'Kiswahili' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setLangInput(opt.id)}
                    className={cn(
                      'px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer',
                      langInput === opt.id
                        ? 'bg-stone-900 text-white dark:bg-emerald-600'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            ) : (
              <span className="text-[11px] text-muted-foreground">
                Or reply <code className="font-mono font-bold">VERIFY</code> from WhatsApp
              </span>
            )}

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
              <span>{isAuthenticated ? 'Send Code to WhatsApp' : 'Text Me on WhatsApp'}</span>
            </button>
          </div>

          {startResult && (
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-3 space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2 font-semibold text-emerald-800 dark:text-emerald-300">
                <span>
                  {startResult.delivery?.sent
                    ? `Message sent to ${startResult.phone_e164}`
                    : `Dry-Run Preview for ${startResult.phone_e164}`}
                </span>
                <span className="font-mono text-[10px] uppercase">
                  {startResult.delivery?.provider || 'dry_run'}
                </span>
              </div>
              <p className="text-muted-foreground whitespace-pre-line leading-relaxed text-[11px]">
                {startResult.preview_message}
              </p>
            </div>
          )}

          {authOtpPreview && (
            <div className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 p-2.5 text-xs text-amber-900 dark:text-amber-200">
              Sandbox/Dry-Run verification code: <strong className="font-mono">{authOtpPreview}</strong>
            </div>
          )}
        </form>
      </div>
    </div>
  );
};

export default WhatsAppPhoneConnectCard;
