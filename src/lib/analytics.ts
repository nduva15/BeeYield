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

const ECOMMERCE_EVENTS = new Set([
  'view_item_list',
  'view_item',
  'add_to_cart',
  'begin_checkout',
  'add_shipping_info',
  'add_payment_info',
  'purchase',
]);

/**
 * Emit a canonical GA4 event via GTM's structured `window.dataLayer.push({ event, ... })`
 * contract (with `{ ecommerce: null }` reset for GA4 Ecommerce events so GTM-KF284247
 * Custom Event & GA4 Event triggers fire cleanly with zero dropped key events).
 * Only invokes direct `window.gtag('event', ...)` when a direct GA4 Measurement ID
 * (`VITE_GA4_MEASUREMENT_ID`) is explicitly configured, preventing double-counting.
 */
export const trackGa4Event = (eventName: string, params: Record<string, any> = {}) => {
  if (typeof window === 'undefined') return;
  const cleanParams: Record<string, any> = {};
  for (const [key, val] of Object.entries(params)) {
    if (val !== undefined && val !== null && val !== '') {
      cleanParams[key] = val;
    }
  }

  const isEcommerce = ECOMMERCE_EVENTS.has(eventName);
  window.dataLayer = window.dataLayer || [];

  if (isEcommerce) {
    // Google's official GTM GA4 Ecommerce spec: clear previous ecommerce object first
    window.dataLayer.push({ ecommerce: null });
    const ecomPayload: Record<string, any> = {};
    for (const k of [
      'currency',
      'value',
      'transaction_id',
      'coupon',
      'shipping',
      'shipping_tier',
      'payment_type',
      'item_list_id',
      'item_list_name',
      'items',
    ]) {
      if (cleanParams[k] !== undefined) {
        ecomPayload[k] = cleanParams[k];
      }
    }
    window.dataLayer.push({
      event: eventName,
      ecommerce: ecomPayload,
      ...cleanParams,
      timestamp: new Date().toISOString(),
    });
  } else {
    window.dataLayer.push({
      event: eventName,
      ...cleanParams,
      timestamp: new Date().toISOString(),
    });
  }

  const directMeasurementId = (import.meta.env.VITE_GA4_MEASUREMENT_ID || '').trim();
  if (directMeasurementId && typeof window.gtag === 'function') {
    window.gtag('event', eventName, cleanParams);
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
  county?: string;
  targetFpa?: number;
  monitoringTier?: string;
  funnelTrack?: string;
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
    county: params.county,
    target_fpa: params.targetFpa,
    monitoring_tier: params.monitoringTier,
    funnel_track: params.funnelTrack,
    inquiry_type: params.inquiryType,
    page_path: typeof window !== 'undefined' ? window.location.pathname : undefined,
  };
  trackGa4Event('generate_lead', payload);
  trackEvent('conversion', { conversion_type: 'lead', ...payload });
};

/**
 * Track GA4 Key Event: sign_up
 */
export const trackSignUp = (
  method: string = 'email',
  portal: string = 'beeyield_dashboard',
  extra: Record<string, any> = {}
) => {
  trackGa4Event('sign_up', {
    method,
    portal,
    page_path: typeof window !== 'undefined' ? window.location.pathname : undefined,
    ...extra,
  });
  trackEvent('conversion', { conversion_type: 'signup', method, portal, ...extra });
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
 * Track GA4 Ecommerce Event: view_item_list
 */
export const trackViewItemList = (params: {
  listId: string;
  listName: string;
  items: AnalyticsEcommerceItem[];
  currency?: string;
}) => {
  trackGa4Event('view_item_list', {
    currency: normalizeCurrency(params.currency),
    item_list_id: params.listId,
    item_list_name: params.listName,
    items: params.items,
  });
};

/**
 * Track GA4 Ecommerce Event: view_item
 */
export const trackViewItem = (item: AnalyticsEcommerceItem, currency: string = 'KES') => {
  trackGa4Event('view_item', {
    currency: normalizeCurrency(currency),
    value: Number((item.price * (item.quantity || 1)).toFixed(2)),
    items: [item],
  });
};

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
  coupon?: string;
  items?: AnalyticsEcommerceItem[];
}) => {
  trackGa4Event('begin_checkout', {
    currency: normalizeCurrency(params.currency),
    value: Number((params.value || 0).toFixed(2)),
    items_count: params.itemsCount,
    checkout_source: params.source,
    coupon: params.coupon,
    items: params.items,
  });
};

/**
 * Track GA4 Ecommerce Event: add_shipping_info
 */
export const trackAddShippingInfo = (params: {
  value: number;
  shippingTier: string;
  currency?: string;
  coupon?: string;
  items?: AnalyticsEcommerceItem[];
}) => {
  trackGa4Event('add_shipping_info', {
    currency: normalizeCurrency(params.currency),
    value: Number((params.value || 0).toFixed(2)),
    shipping_tier: params.shippingTier,
    coupon: params.coupon,
    items: params.items,
  });
};

/**
 * Track GA4 Ecommerce Event: add_payment_info
 */
export const trackAddPaymentInfo = (params: {
  value: number;
  paymentType: string;
  currency?: string;
  coupon?: string;
  items?: AnalyticsEcommerceItem[];
}) => {
  trackGa4Event('add_payment_info', {
    currency: normalizeCurrency(params.currency),
    value: Number((params.value || 0).toFixed(2)),
    payment_type: params.paymentType,
    coupon: params.coupon,
    items: params.items,
  });
};

/**
 * Track GA4 Default Key Event: purchase (deduplicated per transactionId in sessionStorage)
 */
export const trackPurchase = (params: {
  transactionId: string;
  value: number;
  currency?: string;
  paymentMethod?: string;
  coupon?: string;
  shipping?: number;
  items?: AnalyticsEcommerceItem[];
}) => {
  if (typeof window !== 'undefined' && params.transactionId) {
    try {
      const dedupeKey = `beeyield_ga4_purchase_${params.transactionId}`;
      if (window.sessionStorage?.getItem(dedupeKey) === '1') {
        return;
      }
      window.sessionStorage?.setItem(dedupeKey, '1');
    } catch {
      // ignore storage errors
    }
  }
  const isoCurrency = normalizeCurrency(params.currency);
  trackGa4Event('purchase', {
    transaction_id: params.transactionId,
    value: Number((params.value || 0).toFixed(2)),
    currency: isoCurrency,
    payment_type: params.paymentMethod,
    coupon: params.coupon,
    shipping: typeof params.shipping === 'number' ? Number(params.shipping.toFixed(2)) : undefined,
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
 * Track HoneyTrace QR-to-Reorder conversion click (PRD #4)
 */
export const trackQrReorderClick = (params: {
  batchCode: string;
  hiveCode?: string;
  selectedSize: string;
  coupon?: string;
  priceKes?: number;
}) => {
  trackGa4Event('qr_reorder_click', {
    batch_code: params.batchCode,
    hive_code: params.hiveCode,
    selected_size: params.selectedSize,
    coupon: params.coupon,
    currency: 'KES',
    value: params.priceKes,
    page_path: typeof window !== 'undefined' ? window.location.pathname : undefined,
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
 * Track phone dialer clicks (PRD #2)
 */
export const trackPhoneClick = (source: string, extra: Record<string, any> = {}) => {
  trackGa4Event('phone_click', {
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
export const trackCtaClick = (
  ctaName: string,
  destination: string,
  placement: string,
  extra: Record<string, any> = {}
) => {
  trackGa4Event('cta_click', {
    cta_name: ctaName,
    link_url: destination,
    cta_placement: placement,
    page_path: typeof window !== 'undefined' ? window.location.pathname : undefined,
    ...extra,
  });
};

/**
 * Track interactive organic tool engagement (PRD #1)
 */
export const trackToolInteraction = (
  toolName: 'fpa_planner' | 'varroa_wash' | 'inline_honeytrace',
  action: 'interact' | 'complete',
  params: Record<string, any> = {}
) => {
  trackGa4Event(action === 'complete' ? 'organic_tool_complete' : 'organic_tool_interact', {
    tool_name: toolName,
    page_path: typeof window !== 'undefined' ? window.location.pathname : undefined,
    ...params,
  });
};

/**
 * Track B2B Pollination Estimator micro-funnel events (PRD #2)
 */
export const trackEstimatorViewed = (params: {
  prefilledCrop?: string;
  prefilledCounty?: string;
  entrySource?: string;
}) => {
  trackGa4Event('pollination_estimator_viewed', {
    prefilled_crop: params.prefilledCrop,
    prefilled_county: params.prefilledCounty,
    entry_source: params.entrySource,
    page_path: typeof window !== 'undefined' ? window.location.pathname : undefined,
  });
};

export const trackEstimatorCalculated = (params: {
  cropType: string;
  acres: number;
  county: string;
  targetFpa: number;
  recommendedFrames: number;
  hivesMin: number;
  hivesMax: number;
  monitoringTier: string;
  scopeTier?: string;
}) => {
  trackGa4Event('pollination_estimator_calculated', {
    crop_type: params.cropType,
    acres: params.acres,
    county: params.county,
    target_fpa: params.targetFpa,
    recommended_frames: params.recommendedFrames,
    hives_min: params.hivesMin,
    hives_max: params.hivesMax,
    monitoring_tier: params.monitoringTier,
    scope_tier: params.scopeTier,
    page_path: typeof window !== 'undefined' ? window.location.pathname : undefined,
  });
};

export const trackStep1Complete = (params: {
  cropType: string;
  acres: number;
  county: string;
  bloomTiming: string;
  monitoringTier: string;
  poolNeighbours?: boolean;
}) => {
  trackGa4Event('pollination_step1_complete', {
    crop_type: params.cropType,
    acres: params.acres,
    county: params.county,
    bloom_timing: params.bloomTiming,
    monitoring_tier: params.monitoringTier,
    pool_neighbours: params.poolNeighbours ? 'true' : 'false',
    page_path: typeof window !== 'undefined' ? window.location.pathname : undefined,
  });
};

export const trackBloomPlanPdfDownload = (params: {
  cropType: string;
  acres: number;
  county?: string;
  stage: 'pre_submit' | 'post_submit';
}) => {
  trackGa4Event('bloom_plan_pdf_download', {
    crop_type: params.cropType,
    acres: params.acres,
    county: params.county,
    stage: params.stage,
    page_path: typeof window !== 'undefined' ? window.location.pathname : undefined,
  });
};

/**
 * Track Ceba AI Sandbox, WhatsApp-first Start & SaaS Activation events (PRD #3)
 */
export const trackSandboxStart = (params: {
  surface: string;
  modality: 'chat' | 'beesound' | 'optical_gate';
  language?: string;
}) => {
  trackGa4Event('ceba_sandbox_start', {
    surface: params.surface,
    modality: params.modality,
    language: params.language || 'en',
    page_path: typeof window !== 'undefined' ? window.location.pathname : undefined,
  });
};

export const trackSandboxResult = (params: {
  surface: string;
  modality: 'chat' | 'beesound' | 'optical_gate';
  resultState: string;
  offlineEdge?: boolean;
}) => {
  trackGa4Event('ceba_sandbox_result', {
    surface: params.surface,
    modality: params.modality,
    result_state: params.resultState,
    offline_edge: params.offlineEdge ? 'true' : 'false',
    page_path: typeof window !== 'undefined' ? window.location.pathname : undefined,
  });
};

export const trackWhatsAppPublicStart = (params: {
  surface: string;
  language?: string;
  countryPrefix?: string;
  deliveryStatus?: string;
}) => {
  trackGa4Event('whatsapp_public_start', {
    surface: params.surface,
    language: params.language || 'auto',
    country_prefix: params.countryPrefix,
    delivery_status: params.deliveryStatus,
    page_path: typeof window !== 'undefined' ? window.location.pathname : undefined,
  });
};

export const trackWhatsAppLinked = (params: {
  method: 'connect_magic_link' | 'otp' | 'profile_sync';
  surface?: string;
}) => {
  trackGa4Event('whatsapp_account_linked', {
    method: params.method,
    surface: params.surface,
    page_path: typeof window !== 'undefined' ? window.location.pathname : undefined,
  });
};

export const trackOnboardingEvent = (
  action: 'completed' | 'skipped',
  params: {
    stepsCompleted?: number;
    occupation?: string;
    hasWhatsapp?: boolean;
  } = {}
) => {
  trackGa4Event(action === 'completed' ? 'onboarding_completed' : 'onboarding_skipped', {
    steps_completed: params.stepsCompleted,
    skipped: action === 'skipped' ? 'true' : 'false',
    occupation: params.occupation,
    has_whatsapp: params.hasWhatsapp ? 'true' : 'false',
    page_path: typeof window !== 'undefined' ? window.location.pathname : undefined,
  });
};

export const trackFirstAiCheck = (params: {
  tool: 'beesound' | 'beevision' | 'ceba_chat' | 'whatsapp_media';
}) => {
  trackGa4Event('first_ai_check_completed', {
    tool: params.tool,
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
  trackViewItemList,
  trackViewItem,
  trackAddToCart,
  trackBeginCheckout,
  trackAddShippingInfo,
  trackAddPaymentInfo,
  trackPurchase,
  trackQrReorderClick,
  trackWhatsAppClick,
  trackPhoneClick,
  trackTraceabilityVerify,
  trackScrollDepth,
  trackCtaClick,
  trackToolInteraction,
  trackEstimatorViewed,
  trackEstimatorCalculated,
  trackStep1Complete,
  trackBloomPlanPdfDownload,
  trackSandboxStart,
  trackSandboxResult,
  trackWhatsAppPublicStart,
  trackWhatsAppLinked,
  trackOnboardingEvent,
  trackFirstAiCheck,
  reportAiReferralIfPresent,
};
