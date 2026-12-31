import { useCallback } from 'react';
import { analytics, type AnalyticsEcommerceItem } from '@/lib/analytics';

export const useAnalytics = () => {
    const trackEvent = useCallback((eventName: string, params: Record<string, any> = {}) => {
        analytics.trackEvent(eventName, params);
    }, []);

    const trackPageView = useCallback((path: string, title?: string) => {
        analytics.trackPageView(path, title);
    }, []);

    const trackConversion = useCallback((type: 'purchase' | 'signup' | 'lead', value?: number, currency: string = 'KES') => {
        analytics.trackConversion(type, value, currency);
    }, []);

    const trackLead = useCallback((params: Parameters<typeof analytics.trackLead>[0]) => {
        analytics.trackLead(params);
    }, []);

    const trackSignUp = useCallback((method?: string, portal?: string) => {
        analytics.trackSignUp(method, portal);
    }, []);

    const trackAddToCart = useCallback((item: AnalyticsEcommerceItem, currency?: string) => {
        analytics.trackAddToCart(item, currency);
    }, []);

    const trackBeginCheckout = useCallback((params: Parameters<typeof analytics.trackBeginCheckout>[0]) => {
        analytics.trackBeginCheckout(params);
    }, []);

    const trackPurchase = useCallback((params: Parameters<typeof analytics.trackPurchase>[0]) => {
        analytics.trackPurchase(params);
    }, []);

    const trackWhatsAppClick = useCallback((source: string, extra?: Record<string, any>) => {
        analytics.trackWhatsAppClick(source, extra);
    }, []);

    const trackTraceabilityVerify = useCallback((params: Parameters<typeof analytics.trackTraceabilityVerify>[0]) => {
        analytics.trackTraceabilityVerify(params);
    }, []);

    const trackCtaClick = useCallback((ctaName: string, destination: string, placement: string) => {
        analytics.trackCtaClick(ctaName, destination, placement);
    }, []);

    return {
        trackEvent,
        trackPageView,
        trackConversion,
        trackLead,
        trackSignUp,
        trackAddToCart,
        trackBeginCheckout,
        trackPurchase,
        trackWhatsAppClick,
        trackTraceabilityVerify,
        trackCtaClick,
    };
};
