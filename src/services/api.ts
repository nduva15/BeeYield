import { supabaseShop, supabaseBeeYield, supabaseCEBA } from '@/lib/supabase';
import { PRIVATE_ADMIN_PATH } from '@/config/constants';

const RAW_API_URL = import.meta.env.VITE_API_URL || (import.meta.env.PROD ? "/api/v1" : "http://localhost:8000");
const RAW_RUST_API_URL = import.meta.env.VITE_RUST_API_URL || (import.meta.env.PROD ? "/api/v1" : "http://localhost:9091");
const NORMALIZED_API_URL = RAW_API_URL.endsWith('/api/v1')
    ? RAW_API_URL.slice(0, -7)
    : RAW_API_URL.replace(/\/$/, '');
const NORMALIZED_RUST_API_URL = RAW_RUST_API_URL.endsWith('/api/v1')
    ? RAW_RUST_API_URL.slice(0, -7)
    : RAW_RUST_API_URL.replace(/\/$/, '');

export const API_V1_URL = `${NORMALIZED_API_URL}/api/v1`;
export const RUST_API_V1_URL = `${NORMALIZED_RUST_API_URL}/api/v1`;
export const API_BASE_URL = API_V1_URL;
export const AI_API_URL = API_V1_URL;
export const DATA_API_URL = API_V1_URL;
export const AUTH_API_URL = `${NORMALIZED_API_URL}/auth`;

const PUBLIC_API_PATH_PREFIXES = [
    "/contact/",
    "/auth/",  // Auth endpoints don't require backend isolation - they handle it themselves
    "/traceability/",  // Public jar verification must work without a Supabase session
    "/whatsapp/public-",  // Public Poke-style WhatsApp onboarding & info
    "/whatsapp/contact.vcf",  // Public vCard contact card download
];

/**
 * Get the active Supabase client based on endpoint and URL path
 */
const BEEYIELD_API_PREFIXES = [
    '/whatsapp',
    '/messaging',
    '/beeyield',
    '/ceba',
    '/satellite',
    '/kitchen',
];

function isAdminEndpointPath(endpoint?: string): boolean {
    if (!endpoint) return false;
    const normalized = normalizeEndpointPath(endpoint).toLowerCase();
    return normalized.startsWith('/admin') || normalized.startsWith('/api/v1/admin');
}

function isBeeYieldEndpointPath(endpoint?: string): boolean {
    if (!endpoint) return false;
    const normalized = normalizeEndpointPath(endpoint).toLowerCase();
    return BEEYIELD_API_PREFIXES.some(
        (prefix) =>
            normalized === prefix ||
            normalized.startsWith(`${prefix}/`) ||
            normalized === `/api/v1${prefix}` ||
            normalized.startsWith(`/api/v1${prefix}/`)
    );
}

function getActiveClient(endpoint?: string) {
    if (isAdminEndpointPath(endpoint)) {
        return supabaseCEBA || supabaseBeeYield || supabaseShop;
    }
    if (isBeeYieldEndpointPath(endpoint)) {
        return supabaseBeeYield || supabaseShop;
    }
    if (typeof window === 'undefined') return supabaseShop;
    const path = window.location.pathname.toLowerCase();
    // Special handling for admin/ceba paths (including secret VITE_PRIVATE_ADMIN_PATH)
    if (
        (PRIVATE_ADMIN_PATH && path.startsWith(PRIVATE_ADMIN_PATH.toLowerCase())) ||
        path.includes('/ceba') ||
        path.includes('/admin') ||
        path.startsWith('/admin')
    ) {
        return supabaseCEBA || supabaseBeeYield || supabaseShop;
    }
    // Special handling for beeyield portal routes (parity with AuthContext)
    if (
        path.includes('beeyield') ||
        path.startsWith('/whatsapp') ||
        path.startsWith('/assistant') ||
        path.startsWith('/bee-calculator') ||
        path.startsWith('/calculator-suite') ||
        path.startsWith('/measurements') ||
        path === '/auth'
    ) {
        return supabaseBeeYield || supabaseShop;
    }
    return supabaseShop;
}

type BackendCacheKey = 'shop' | 'beeyield' | 'ceba';

type SessionCacheEntry = {
    session: any | null;
    lastSessionFetch: number;
    sessionPromise: Promise<{ session: any | null; backend: BackendCacheKey }> | null;
};

const sessionCache = new Map<string, SessionCacheEntry>();
let authListenersAttached = false;

function getClientCacheKey(activeClient = getActiveClient()): BackendCacheKey {
    if (activeClient === supabaseBeeYield) return 'beeyield';
    if (activeClient === supabaseCEBA) return 'ceba';
    return 'shop';
}

function getSessionCacheEntry(cacheKey: string): SessionCacheEntry {
    let entry = sessionCache.get(cacheKey);
    if (!entry) {
        entry = {
            session: null,
            lastSessionFetch: 0,
            sessionPromise: null,
        };
        sessionCache.set(cacheKey, entry);
    }
    return entry;
}

function isSessionFresh(session: any): boolean {
    if (!session?.access_token) return false;
    if (typeof session.expires_at === 'number') {
        return session.expires_at * 1000 > Date.now() + 30_000;
    }
    return true;
}

export function clearApiSessionCache(cacheKey?: BackendCacheKey): void {
    if (!cacheKey) {
        sessionCache.clear();
        return;
    }
    const entry = sessionCache.get(cacheKey);
    if (entry) {
        entry.session = null;
        entry.lastSessionFetch = 0;
        entry.sessionPromise = null;
    }
}

function ensureAuthCacheListeners(): void {
    if (authListenersAttached || typeof window === 'undefined') return;
    authListenersAttached = true;

    const pairs: Array<[BackendCacheKey, any]> = [
        ['shop', supabaseShop],
        ['beeyield', supabaseBeeYield],
        ['ceba', supabaseCEBA],
    ];
    for (const [key, client] of pairs) {
        if (!client?.auth?.onAuthStateChange) continue;
        client.auth.onAuthStateChange((event: string, session: any) => {
            const entry = getSessionCacheEntry(key);
            if (event === 'SIGNED_OUT' || !session?.access_token) {
                entry.session = null;
                entry.lastSessionFetch = 0;
                return;
            }
            entry.session = session;
            entry.lastSessionFetch = Date.now();
        });
    }
}

async function resolveClientSession(client: any, forceRefresh: boolean): Promise<any | null> {
    if (!client?.auth) return null;
    if (forceRefresh) {
        try {
            const { data } = await client.auth.refreshSession();
            if (data?.session?.access_token) {
                return data.session;
            }
        } catch {
            // Fall through to getSession
        }
    }
    const { data: { session } } = await client.auth.getSession();
    if (isSessionFresh(session)) {
        return session;
    }
    if (session?.refresh_token) {
        try {
            const { data } = await client.auth.refreshSession();
            if (data?.session?.access_token) {
                return data.session;
            }
        } catch {
            // Ignore refresh errors and evaluate raw session below
        }
    }
    if (session?.access_token && (typeof session.expires_at !== 'number' || session.expires_at * 1000 > Date.now())) {
        return session;
    }
    return null;
}

/**
 * Get authentication headers from Supabase session with caching and concurrency protection
 * CRITICAL: Enforces backend isolation across shop, beeyield, and ceba
 */
export async function getAuthHeaders(endpoint?: string, forceRefresh = false): Promise<Record<string, string>> {
    ensureAuthCacheListeners();
    const activeClient = getActiveClient(endpoint);
    if (!activeClient) return {};
    const cacheKey = getClientCacheKey(activeClient);
    const cacheEntry = getSessionCacheEntry(cacheKey);

    const now = Date.now();
    // Cache session for 60 seconds only while token remains fresh
    if (!forceRefresh && isSessionFresh(cacheEntry.session) && (now - cacheEntry.lastSessionFetch < 60000)) {
        return {
            'Authorization': `Bearer ${cacheEntry.session.access_token}`,
            'X-Backend': cacheKey,
        };
    }

    if (forceRefresh) {
        cacheEntry.session = null;
        cacheEntry.lastSessionFetch = 0;
        cacheEntry.sessionPromise = null;
    }

    // If a request is already in flight, wait for it
    if (cacheEntry.sessionPromise) {
        try {
            const resolved = await cacheEntry.sessionPromise;
            if (resolved.session?.access_token) {
                return {
                    'Authorization': `Bearer ${resolved.session.access_token}`,
                    'X-Backend': resolved.backend,
                };
            }
        } catch {
            // If promise fails, fall through to create a new one
        }
    }

    // Create a new session fetch promise
    cacheEntry.sessionPromise = (async () => {
        try {
            const session = await resolveClientSession(activeClient, forceRefresh);
            if (session?.access_token) {
                cacheEntry.session = session;
                cacheEntry.lastSessionFetch = Date.now();
                return { session, backend: cacheKey };
            }

            // Admin fallback: allow verified BeeYield session if CEBA client is signed out
            if (isAdminEndpointPath(endpoint) && supabaseBeeYield && activeClient !== supabaseBeeYield) {
                const fallbackSession = await resolveClientSession(supabaseBeeYield, forceRefresh);
                if (fallbackSession?.access_token) {
                    return { session: fallbackSession, backend: 'beeyield' as BackendCacheKey };
                }
            }

            // BeeYield endpoints (including WhatsApp/Messaging): allow CEBA sole-admin fallback, never Shop
            if (isBeeYieldEndpointPath(endpoint) && supabaseCEBA && activeClient !== supabaseCEBA) {
                const cebaFallback = await resolveClientSession(supabaseCEBA, forceRefresh);
                if (cebaFallback?.access_token) {
                    return { session: cebaFallback, backend: 'ceba' as BackendCacheKey };
                }
            }

            cacheEntry.session = null;
            cacheEntry.lastSessionFetch = 0;
            return { session: null, backend: cacheKey };
        } catch (error) {
            console.error('Error getting auth headers:', error);
            return { session: null, backend: cacheKey };
        } finally {
            cacheEntry.sessionPromise = null;
        }
    })();

    const resolved = await cacheEntry.sessionPromise;
    if (resolved.session?.access_token) {
        return {
            'Authorization': `Bearer ${resolved.session.access_token}`,
            'X-Backend': resolved.backend,
        };
    }

    return {};
}

/**
 * Get the appropriate base URL based on the endpoint
 */
function normalizeEndpointPath(endpoint: string): string {
    if (endpoint.startsWith('http')) {
        try {
            return new URL(endpoint).pathname;
        } catch {
            return endpoint;
        }
    }
    return endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
}

function shouldUseRustApi(endpoint: string): boolean {
    const path = normalizeEndpointPath(endpoint).replace(/\/+$/, '');

    if (
        path === '/api/v1/beeyield/apiaries' ||
        path.startsWith('/api/v1/beeyield/apiaries/') ||
        path === '/api/v1/beeyield/hives' ||
        path.startsWith('/api/v1/beeyield/hives/') ||
        path === '/api/v1/beeyield/notes' ||
        path.startsWith('/api/v1/beeyield/notes/')
    ) {
        return true;
    }

    if (path === '/api/v1/beeyield/requests') {
        return true;
    }

    if (path.startsWith('/api/v1/beeyield/requests/')) {
        return !path.endsWith('/comments');
    }

    return false;
}

function isPublicApiEndpoint(endpoint: string): boolean {
    const path = normalizeEndpointPath(endpoint);
    return PUBLIC_API_PATH_PREFIXES.some((prefix) => path.startsWith(prefix) || path.startsWith(`/api/v1${prefix}`));
}

export function getBaseUrl(endpoint: string): string {
    return shouldUseRustApi(endpoint) ? RUST_API_V1_URL : API_V1_URL;
}

function getRequestTimeoutMs(endpoint: string): number {
    const path = normalizeEndpointPath(endpoint);
    if (
        path.includes('/ceba-test') ||
        path.includes('/ceba-media-test') ||
        path.includes('/sync-account-phone') ||
        path.includes('/beegpt') ||
        path.includes('/beeyield-ai') ||
        path.includes('/cv/') ||
        path.includes('/acoustic') ||
        path.includes('/vision') ||
        path.includes('/sound') ||
        path.includes('/ml/')
    ) {
        return 60000;
    }
    return 20000;
}

// Helper function for API calls with error handling
export async function apiRequest<T>(
    endpoint: string,
    options?: RequestInit
): Promise<T> {
    const baseUrl = getBaseUrl(endpoint);

    // Construct full URL
    let url = endpoint;
    if (!endpoint.startsWith('http')) {
        const path = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
        url = `${baseUrl}${path}`;
    }

    const isPublic = isPublicApiEndpoint(endpoint);
    const authHeaders = isPublic ? {} : await getAuthHeaders(endpoint);

    const executeFetch = (resolvedAuthHeaders: Record<string, string>) => {
        const fetchOptions: RequestInit = {
            ...options,
            headers: {
                "Content-Type": "application/json",
                ...resolvedAuthHeaders,
                ...options?.headers,
            },
        };

        if (!fetchOptions.signal && typeof AbortSignal !== 'undefined' && AbortSignal.timeout) {
            fetchOptions.signal = AbortSignal.timeout(getRequestTimeoutMs(endpoint));
        }

        return fetch(url, fetchOptions);
    };

    try {
        let response = await executeFetch(authHeaders);

        // Single transparent refresh + retry if an edge JWT just expired or crossed routes
        if (response.status === 401 && !isPublic) {
            const refreshedHeaders = await getAuthHeaders(endpoint, true);
            if (refreshedHeaders.Authorization && refreshedHeaders.Authorization !== authHeaders.Authorization) {
                response = await executeFetch(refreshedHeaders);
            }
        }

        if (!response.ok) {
            let errorData: any = {};
            const text = await response.text();
            try {
                errorData = JSON.parse(text);
            } catch (e) {
                errorData = { detail: `API Error ${response.status}: ${response.statusText}` };
            }
            const err = new Error(errorData.detail || errorData.error || errorData.message || `API Error: ${response.status}`);
            (err as Error & { status?: number; responseBody?: unknown }).status = response.status;
            (err as Error & { status?: number; responseBody?: unknown }).responseBody = errorData;
            throw err;
        }

        const responseText = await response.text();
        if (!responseText) return {} as T;

        try {
            return JSON.parse(responseText);
        } catch (e) {
            console.error("Failed to parse JSON for endpoint:", endpoint);
            const err = new Error('Invalid JSON response from server');
            (err as any).cause = e;
            throw err;
        }
    } catch (error: any) {
        if (error.name === 'AbortError' || error.name === 'TimeoutError') {
            if (!isPublicApiEndpoint(endpoint)) {
                console.error(`API Timeout for ${endpoint}: Server took too long to respond.`, error);
            }
            throw new Error(`Connection timeout: The server took too long to respond. Please try again.`, { cause: error });
        } else if (error.message && error.message.includes('fetch')) {
            if (!isPublicApiEndpoint(endpoint)) {
                console.error(`Network Error for ${endpoint}:`, error);
            }
            throw new Error(`Network error: Unable to connect to the server. Please check your connection.`, { cause: error });
        } else {
            if (endpoint.includes('/shop/wishlist')) {
                console.warn(`[Shop] /shop/wishlist API unavailable (${error.message}), continuing with Supabase/localStorage.`);
            } else if (!isPublicApiEndpoint(endpoint)) {
                console.error(`API Error for ${endpoint}:`, error);
            }
            throw error;
        }
    }
}

// GET request helper
export async function apiGet<T>(
    endpoint: string,
    params?: Record<string, unknown>,
    options?: RequestInit
): Promise<T> {
    let url = endpoint;
    if (params) {
        const stringParams: Record<string, string> = {};
        Object.entries(params).forEach(([key, value]) => {
            if (value !== undefined && value !== null) {
                stringParams[key] = String(value);
            }
        });
        const query = new URLSearchParams(stringParams).toString();
        url += `${url.includes('?') ? '&' : '?'}${query}`;
    }
    return apiRequest<T>(url, { method: "GET", ...options });
}

// POST request helper
export async function apiPost<T>(
    endpoint: string,
    data: unknown,
    options?: RequestInit
): Promise<T> {
    return apiRequest<T>(endpoint, {
        method: "POST",
        body: JSON.stringify(data),
        ...options
    });
}

// PUT request helper
export async function apiPut<T>(
    endpoint: string,
    data: unknown,
    options?: RequestInit
): Promise<T> {
    return apiRequest<T>(endpoint, {
        method: "PUT",
        body: JSON.stringify(data),
        ...options
    });
}

// PATCH request helper
export async function apiPatch<T>(
    endpoint: string,
    data: unknown,
    options?: RequestInit
): Promise<T> {
    return apiRequest<T>(endpoint, {
        method: "PATCH",
        body: JSON.stringify(data),
        ...options
    });
}

// DELETE request helper
export async function apiDelete<T>(
    endpoint: string,
    options?: RequestInit
): Promise<T> {
    return apiRequest<T>(endpoint, { method: "DELETE", ...options });
}

/**
 * Handle file downloads from the API
 */
export async function apiDownload(
    endpoint: string,
    data: any = {},
    filename?: string
): Promise<Blob> {
    const baseUrl = getBaseUrl(endpoint);
    const url = endpoint.startsWith('http') ? endpoint : `${baseUrl}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;
    const authHeaders = await getAuthHeaders(endpoint);

    const response = await fetch(url, {
        method: "POST", // Most downloads use POST with body data
        headers: {
            "Content-Type": "application/json",
            ...authHeaders,
        },
        body: JSON.stringify(data),
    });

    if (!response.ok) {
        throw new Error(`Download failed: ${response.status} ${response.statusText}`);
    }

    const blob = await response.blob();

    if (filename) {
        const url = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.setAttribute('download', filename);
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.URL.revokeObjectURL(url);
    }

    return blob;
}
