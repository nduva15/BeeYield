import {
  classifyAiReferrer,
  isPrivateDisallowedPath,
} from '../../packages/api-contracts/src/admin-ai-traffic';

/**
 * BeeYield Analytics Utility
 * Interface for Google Analytics 4 (GA4) via Google Tag Manager (GTM)
 * plus privacy-safe AI answer-engine referral attribution.
 */

declare global {
  interface Window {
    dataLayer: any[];
  }
}

const AI_REFERRAL_SESSION_KEY = 'beeyield_ai_ref_reported_v1';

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
 * Push an event to the GTM dataLayer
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
 * Track page views manually if needed (GTM usually handles history changes, but explicit is safer)
 */
export const trackPageView = (path: string, title?: string) => {
  reportAiReferralIfPresent(path);
  trackEvent('page_view', {
    page_path: path,
    page_title: title || document.title,
  });
};

/**
 * Track specific high-value conversions
 */
export const trackConversion = (type: 'purchase' | 'signup' | 'lead', value?: number, currency: string = 'KSH') => {
  trackEvent('conversion', {
    conversion_type: type,
    value,
    currency,
  });
};

export const analytics = {
  trackEvent,
  trackPageView,
  trackConversion,
  reportAiReferralIfPresent,
};
