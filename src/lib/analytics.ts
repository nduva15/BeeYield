import {
  classifyAiReferrer,
  isPrivateDisallowedPath,
} from '../../packages/api-contracts/src/admin-ai-traffic';

/**
 * BeeYield Analytics Utility
 * Interface for Google Analytics 4 (GA4) via Google Tag Manager (GTM)
 * and standard gtag('event', ...) key-event emission, plus privacy-safe
 * AI answer-engine referral attribution.
 */

declare global {
  interface Window {
    dataLayer: any[];
    gtag?: (...args: any[]) => void;
  }
}

const AI_REFERRAL_SESSION_KEY = 'beeyield_ai_ref_reported_v1';

/** Normalize currency to strict ISO-4217 (GA4 drops non-ISO codes like "KSH"). */
export const normalizeCurrency = (currency?: string): string => {
  const code = (currency || 'KES').trim().toUpperCase();
  return code === 'KSH' ? 'KES' : code;
};

/**
 * Emit a standard GA4 event directly via gtag('event', ...) so GA4 receives
 * key events (generate_lead, purchase, sign_up, add_to_cart, begin_checkout,
 * scroll_depth, whatsapp_click, honeytrace_verify) immediately without
 * requiring custom GTM event triggers for every event name.
 */
export const trackGa4Event = (eventName: string, params: Record<string, any> = {}) => {
  if (typeof window === 'undefined') return;
  const cleanParams: Record<string, any> = {};
  for (const [key, val] of Object.entries(params)) {
    if (val !== undefined && val !== null && val !== '') {
      cleanParams[key] = val;
    }
  }

  if (typeof window.gtag === 'function') {
    window.gtag('event', eventName, cleanParams);
  } else if (Array.isArray(window.dataLayer)) {
    window.dataLayer.push({
      event: eventName,
      ...cleanParams,
      timestamp: new Date().toISOString(),
    });
  }

  if (import.meta.env.DEV) {
    console.log(`[Analytics/GA4] ${eventName}`, cleanParams);
  }
};

/**
 * Report genuine AI answer-engine referrals (ChatGPT, Perplexity, Claude,
 * Gemini, Duck.ai, Le Chat, Copilot, Meta AI) once per browser session.
 */
export const reportAiReferralIfPresent = (path: string) => {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (isPrivateDisallowedPath(path)) return;
  const ref = document.referrer || '';
  const match = classifyAiReferrer(ref);
  if (!match) return;

  try {
    const dedupeVal = `${match.host}|${path}`;
    if (window.sessionStorage?.getItem(AI_REFERRAL_SESSION_KEY) === dedupeVal) {
      return;
    }
    window.sessionStorage?.setItem(AI_REFERRAL_SESSION_KEY, dedupeVal);
  } catch {
    // ignore storage errors in restricted browsing modes
  }

  const payload = JSON.stringify({
    event_kind: 'ai_referral',
    path,
    referrer_url: ref,
    http_status: 200,
    source: 'client_beacon',
  });

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([payload], { type: 'application/json' });
      navigator.sendBeacon('/api/v1/ai-traffic/collect', blob);
    } else {
      void fetch('/api/v1/ai-traffic/collect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        keepalive: true,
      }).catch(() => undefined);
    }
  } catch {
    // never block UX on telemetry errors
  }

  trackEvent('ai_referral_visit', {
    ai_engine: match.engine,
    ai_vendor: match.vendor,
    referrer_host: match.host,
    landing_path: path,
  });
};

/**
 * Push a custom event to the GTM dataLayer
 */
export const trackEvent = (eventName: string, params: Record<string, any> = {}) => {
  if (typeof window !== 'undefined' && window.dataLayer) {
    window.dataLayer.push({
      event: eventName,
      ...params,
      timestamp: new Date().toISOString(),
    });

    if (import.meta.env.DEV) {
      console.log(`[Analytics] Event tracked: ${eventName}`, params);
    }
  } else if (import.meta.env.DEV) {
    console.warn(`[Analytics] dataLayer not found. Event "${eventName}" not tracked.`);
  }
};

/**
 * Track SPA page views cleanly on route transitions.
 */
export const trackPageView = (path: string, title?: string) => {
  reportAiReferralIfPresent(path);
  trackEvent('page_view', {
    page_path: path,
    page_title: title || (typeof document !== 'undefined' ? document.title : ''),
    page_location: typeof window !== 'undefined' ? window.location.href : undefined,
  });
};

/**
 * Track GA4 Key Event: generate_lead (pollination requests, inquiries, newsletter, WhatsApp quotes)
 */
export const trackLead = (params: {
  source: string;
  label?: string;
  value?: number;
  currency?: string;
  cropType?: string;
  acres?: number;
  inquiryType?: string;
}) => {
  const currency = normalizeCurrency(params.currency);
  const payload = {
    lead_source: params.source,
    event_label: params.label,
    currency,
    value: typeof params.value === 'number' && Number.isFinite(params.value) ? params.value : 1,
    crop_type: params.cropType,
    acres: params.acres,
    inquiry_type: params.inquiryType,
    page_path: typeof window !== 'undefined' ? window.location.pathname : undefined,
  };
  trackGa4Event('generate_lead', payload);
  trackEvent('conversion', { conversion_type: 'lead', ...payload });
};

/**
 * Track GA4 Key Event: sign_up
 */
export const trackSignUp = (method: string = 'email', portal: string = 'beeyield_dashboard') => {
  trackGa4Event('sign_up', {
    method,
    portal,
    page_path: typeof window !== 'undefined' ? window.location.pathname : undefined,
  });
  trackEvent('conversion', { conversion_type: 'signup', method, portal });
};

export interface AnalyticsEcommerceItem {
  item_id: string;
  item_name: string;
  item_category?: string;
  item_variant?: string;
  price: number;
  quantity: number;
}

/**
 * Track GA4 Ecommerce Event: add_to_cart
 */
export const trackAddToCart = (item: AnalyticsEcommerceItem, currency: string = 'KES') => {
  const isoCurrency = normalizeCurrency(currency);
  const value = Number((item.price * item.quantity).toFixed(2));
  trackGa4Event('add_to_cart', {
    currency: isoCurrency,
    value,
    items: [item],
  });
};

/**
 * Track GA4 Ecommerce Event: begin_checkout
 */
export const trackBeginCheckout = (params: {
  value: number;
  itemsCount: number;
  source?: string;
  currency?: string;
}) => {
  trackGa4Event('begin_checkout', {
    currency: normalizeCurrency(params.currency),
    value: Number((params.value || 0).toFixed(2)),
    items_count: params.itemsCount,
    checkout_source: params.source,
  });
};

/**
 * Track GA4 Default Key Event: purchase
 */
export const trackPurchase = (params: {
  transactionId: string;
  value: number;
  currency?: string;
  paymentMethod?: string;
  items?: AnalyticsEcommerceItem[];
}) => {
  const isoCurrency = normalizeCurrency(params.currency);
  trackGa4Event('purchase', {
    transaction_id: params.transactionId,
    value: Number((params.value || 0).toFixed(2)),
    currency: isoCurrency,
    payment_type: params.paymentMethod,
    items: params.items,
  });
  trackEvent('conversion', {
    conversion_type: 'purchase',
    transaction_id: params.transactionId,
    value: params.value,
    currency: isoCurrency,
  });
};

/**
 * Track WhatsApp intent clicks (Ceba AI onboarding, fast pollination quotes, direct support)
 */
export const trackWhatsAppClick = (source: string, extra: Record<string, any> = {}) => {
  trackGa4Event('whatsapp_click', {
    click_source: source,
    page_path: typeof window !== 'undefined' ? window.location.pathname : undefined,
    ...extra,
  });
};

/**
 * Track HoneyTrace QR batch verifications
 */
export const trackTraceabilityVerify = (params: {
  batchCode: string;
  verified: boolean;
  source?: string;
}) => {
  trackGa4Event('honeytrace_verify', {
    batch_code: params.batchCode,
    verified: params.verified,
    verify_source: params.source || 'traceability_page',
  });
};

/**
 * Track multi-threshold scroll depth (25%, 50%, 75%, 90%) so long blog/pSEO
 * pages capture real reading engagement instead of relying solely on GA4's 90% threshold.
 */
export const trackScrollDepth = (percent: 25 | 50 | 75 | 90, path: string) => {
  trackGa4Event('scroll_depth', {
    percent_scrolled: percent,
    page_path: path,
  });
};

/**
 * Track contextual CTA clicks across organic landing pages
 */
export const trackCtaClick = (ctaName: string, destination: string, placement: string) => {
  trackGa4Event('cta_click', {
    cta_name: ctaName,
    link_url: destination,
    cta_placement: placement,
    page_path: typeof window !== 'undefined' ? window.location.pathname : undefined,
  });
};

/**
 * Backward-compatible conversion helper upgraded to emit standard GA4 Key Events
 */
export const trackConversion = (
  type: 'purchase' | 'signup' | 'lead',
  value?: number,
  currency: string = 'KES'
) => {
  const isoCurrency = normalizeCurrency(currency);
  if (type === 'lead') {
    trackLead({ source: 'generic_lead', value, currency: isoCurrency });
    return;
  }
  if (type === 'signup') {
    trackSignUp('email', 'beeyield');
    return;
  }
  trackGa4Event('purchase', {
    value: typeof value === 'number' ? value : 0,
    currency: isoCurrency,
  });
  trackEvent('conversion', {
    conversion_type: type,
    value,
    currency: isoCurrency,
  });
};

export const analytics = {
  trackEvent,
  trackGa4Event,
  trackPageView,
  trackConversion,
  trackLead,
  trackSignUp,
  trackAddToCart,
  trackBeginCheckout,
  trackPurchase,
  trackWhatsAppClick,
  trackTraceabilityVerify,
  trackScrollDepth,
  trackCtaClick,
  reportAiReferralIfPresent,
};
