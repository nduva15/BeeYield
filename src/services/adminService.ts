import { supabaseShop, supabaseBeeYield, supabaseCEBA } from '@/lib/supabase';
import type { SupabaseClient } from '@supabase/supabase-js';
import { apiGet, apiPost, apiPut, apiDelete } from './api';

// Prioritize CEBA client for admin operations, fallback to shop if not available (though unlikely)
const supabase = supabaseCEBA || supabaseShop;
// Dedicated BeeYield client for direct fallback queries on BeeYield directory & operations tables
const beeyieldSupabase = supabaseCEBA || supabaseBeeYield || supabaseShop;

function getAllSupabaseClients(): Array<{ label: 'shop' | 'beeyield' | 'ceba'; client: SupabaseClient }> {
    const raw: Array<{ label: 'shop' | 'beeyield' | 'ceba'; client: SupabaseClient | null | undefined }> = [
        { label: 'shop', client: supabaseShop },
        { label: 'beeyield', client: supabaseBeeYield },
        { label: 'ceba', client: supabaseCEBA },
    ];
    const unique: Array<{ label: 'shop' | 'beeyield' | 'ceba'; client: SupabaseClient }> = [];
    const seen = new Set<SupabaseClient>();
    for (const item of raw) {
        if (item.client && !seen.has(item.client)) {
            seen.add(item.client);
            unique.push({ label: item.label, client: item.client });
        }
    }
    return unique;
}

async function queryTableOnClient(
    client: SupabaseClient,
    table: string,
    selectExpr = '*',
    orderCol?: string,
): Promise<any[]> {
    try {
        if (orderCol) {
            const { data, error } = await (client as any)
                .from(table)
                .select(selectExpr)
                .order(orderCol, { ascending: false });
            if (!error && Array.isArray(data)) return data;
        }
        const { data, error } = await (client as any).from(table).select(selectExpr);
        if (!error && Array.isArray(data)) return data;
    } catch {
        // Ignore individual client/table errors so other configured projects still hydrate
    }
    return [];
}

async function queryMergedAcrossAllClients(
    table: string,
    options: {
        selectExpr?: string;
        orderCol?: string;
        dedupeKeys?: string[];
    } = {},
): Promise<any[]> {
    const { selectExpr = '*', orderCol = 'created_at', dedupeKeys = ['id'] } = options;
    const clients = getAllSupabaseClients();
    if (clients.length === 0) return [];

    const results = await Promise.all(
        clients.map(({ client }) => queryTableOnClient(client, table, selectExpr, orderCol)),
    );

    const merged: any[] = [];
    const seen = new Map<string, number>();

    for (const rows of results) {
        for (const row of rows) {
            if (!row || typeof row !== 'object') continue;
            let key: string | null = null;
            for (const k of dedupeKeys) {
                const v = row[k];
                if (v !== undefined && v !== null && String(v).trim()) {
                    key = `${k}:${String(v).trim().toLowerCase()}`;
                    break;
                }
            }
            if (key && seen.has(key)) {
                const idx = seen.get(key)!;
                const existing = merged[idx];
                for (const [field, val] of Object.entries(row)) {
                    if ((existing[field] === undefined || existing[field] === null || existing[field] === '') && val !== undefined && val !== null && val !== '') {
                        existing[field] = val;
                    }
                }
                continue;
            }
            if (key) seen.set(key, merged.length);
            merged.push({ ...row });
        }
    }

    return merged.sort((a, b) =>
        String(b?.created_at || b?.harvest_date || '').localeCompare(String(a?.created_at || a?.harvest_date || '')),
    );
}

function normalizePollinationFallbackRow(row: any, sourceTable: string) {
    const fullName = row?.full_name || row?.name || row?.farmer_name || row?.first_name || '';
    const acresVal = Number(row?.acres ?? row?.farm_size_acres ?? row?.farm_size ?? row?.acreage ?? 0) || 0;
    const location = row?.farm_location || row?.location || row?.county || row?.region || '';
    const notes = row?.additional_info || row?.notes || row?.message || '';
    const crop = row?.crop_type || row?.crop || '';
    return {
        ...row,
        full_name: fullName,
        name: fullName,
        crop_type: crop,
        crop,
        acres: acresVal,
        farm_size: acresVal,
        acreage: acresVal,
        farm_size_acres: acresVal,
        farm_location: location,
        location,
        additional_info: notes,
        notes,
        status: row?.status || 'pending',
        source_table: sourceTable,
    };
}

function normalizeContactFallbackRow(row: any, sourceTable: string) {
    const fullName =
        row?.name ||
        row?.full_name ||
        `${row?.first_name || ''} ${row?.last_name || ''}`.trim() ||
        '';
    return {
        ...row,
        name: fullName,
        full_name: fullName,
        subject: row?.subject || row?.topic || (row?.inquiry_type ? String(row.inquiry_type).toUpperCase() : 'GENERAL'),
        status: row?.status || 'new',
        source_table: sourceTable,
    };
}

function normalizeApplicationFallbackRow(row: any, sourceTable: string) {
    const formData = row?.form_specific_data && typeof row.form_specific_data === 'object' ? row.form_specific_data : {};
    const jobTitle =
        row?.jobs?.title ||
        row?.job_title ||
        formData?.job_title ||
        String(row?.topic || '').replace(/^Career Application — /i, '') ||
        'General Application';
    const fullName =
        row?.full_name ||
        row?.name ||
        `${row?.first_name || ''} ${row?.last_name || ''}`.trim() ||
        'Applicant';
    const rawStatus = String(row?.status || '').toLowerCase();
    return {
        ...row,
        full_name: fullName,
        name: fullName,
        job_title: jobTitle,
        jobs: row?.jobs || { title: jobTitle },
        resume_url: row?.resume_url || row?.resume_filename || formData?.resume_filename || '',
        status: !rawStatus || rawStatus === 'new' ? 'applied' : rawStatus,
        source_table: sourceTable,
    };
}

function extractMissingColumn(err: any): string | null {
    const msg = String(err?.message || err?.details || err?.hint || '');
    const m = msg.match(/Could not find the '([^']+)' column/i) || msg.match(/column "([^"]+)" of relation/i);
    return m ? m[1] : null;
}

async function sbInsertWithRetry(client: any, table: string, payload: Record<string, any>) {
    const working: Record<string, any> = {};
    for (const [k, v] of Object.entries(payload)) {
        if (v !== undefined && v !== null) working[k] = v;
    }
    for (let i = 0; i < 8; i++) {
        const { data, error } = await client.from(table).insert(working).select().maybeSingle();
        if (!error) return data;
        const missing = extractMissingColumn(error);
        if (missing && missing in working) {
            delete working[missing];
            continue;
        }
        throw error;
    }
    throw new Error(`Failed to insert into ${table}`);
}

async function sbUpdateWithRetry(client: any, table: string, matchCol: string, matchVal: string, payload: Record<string, any>) {
    const working: Record<string, any> = {};
    for (const [k, v] of Object.entries(payload)) {
        if (v !== undefined && v !== null) working[k] = v;
    }
    if (Object.keys(working).length === 0) return null;
    for (let i = 0; i < 8; i++) {
        const { data, error } = await client.from(table).update(working).eq(matchCol, matchVal).select().maybeSingle();
        if (!error) return data;
        const missing = extractMissingColumn(error);
        if (missing && missing in working) {
            delete working[missing];
            if (Object.keys(working).length === 0) return null;
            continue;
        }
        throw error;
    }
    throw new Error(`Failed to update ${table}`);
}

async function updateAcrossAllClients(
    tables: string[],
    id: string,
    payload: Record<string, any>,
    matchCol = 'id',
) {
    const clients = getAllSupabaseClients();
    if (clients.length === 0) throw new Error('Supabase not initialized');

    let updated: any = null;
    let lastError: any = null;
    for (const { client } of clients) {
        for (const table of tables) {
            try {
                const res = await sbUpdateWithRetry(client, table, matchCol, id, payload);
                if (res) updated = res;
            } catch (err) {
                lastError = err;
            }
        }
    }
    if (updated) return updated;
    if (lastError) throw lastError;
    return { id, ...payload };
}

async function deleteAcrossAllClients(tables: string[], id: string, matchCol = 'id') {
    const clients = getAllSupabaseClients();
    if (clients.length === 0) throw new Error('Supabase not initialized');

    let anySucceeded = false;
    let lastError: any = null;
    for (const { client } of clients) {
        for (const table of tables) {
            try {
                const { error } = await (client as any).from(table).delete().eq(matchCol, id);
                if (!error) anySucceeded = true;
                else lastError = error;
            } catch (err) {
                lastError = err;
            }
        }
    }
    if (!anySucceeded && lastError) throw lastError;
    return { success: true };
}

async function insertAcrossPrimaryClient(table: string, payload: Record<string, any>) {
    const clients = getAllSupabaseClients();
    if (clients.length === 0) throw new Error('Supabase not initialized');
    let lastError: any = null;
    for (const { client } of clients) {
        try {
            return await sbInsertWithRetry(client, table, payload);
        } catch (err) {
            lastError = err;
        }
    }
    throw lastError || new Error(`Failed to insert into ${table}`);
}

// Diagnostic check
if (!import.meta.env.VITE_SUPABASE_URL || !import.meta.env.VITE_SUPABASE_ANON_KEY) {
    console.error("FATAL: Supabase environment variables are missing in Admin Service!");
}

// Interfaces for admin data
export interface HoneyBatchInput {
    batch_code?: string;
    honey_type: string;
    harvest_date: string;
    packaged_date?: string;
    quantity_kg: number;
    processing_method: string;
    farmer_name?: string;
    farmer_phone?: string;
    beekeeper_name?: string;
    beekeeper_id?: string;
    apiary_name?: string;
    location_county?: string;
    location_region?: string;
    latitude?: number;
    longitude?: number;
    quality_grade?: string;
    certifications?: string[];
    moisture_content?: number;
    color_grade?: string;
    status?: string;
}

export interface ProductInput {
    name: string;
    description?: string;
    category: string;
    images?: string[];
    badge?: string;
    is_active?: boolean;
    variants?: {
        size: string;
        price_kes: number;
        stock_quantity: number;
        is_available?: boolean;
    }[];
}

export interface ApiaryInput {
    name: string;
    location_name?: string;
    county?: string;
    region?: string;
    latitude?: number;
    longitude?: number;
    farmer_id?: string;
    status?: string;
}

export interface HiveInput {
    hive_code: string;
    apiary_id: string;
    type?: string;
    installation_date?: string;
    last_inspection_date?: string;
    status?: string;
    notes?: string;
}

export interface FarmerInput {
    name: string;
    phone?: string;
    email?: string;
    id_number?: string;
    experience_years?: number;
    story?: string;
    latitude?: number;
    longitude?: number;
    location_name?: string;
    region?: string;
    county?: string;
    ward?: string;
    certification_status?: string;
    status?: string;
}

export interface ActivityLog {
    id: string;
    activity_type: string;
    action: string;
    entity_type: string;
    entity_id?: string;
    entity_reference?: string;
    user_email?: string;
    user_name?: string;
    created_at: string;
    metadata?: any;
}

export interface DocumentLog {
    id: string;
    document_type: string;
    document_name: string;
    file_format: string;
    category: string;
    related_entity_reference?: string;
    download_count: number;
    created_at: string;
}

export interface TracingHistory {
    id: string;
    batch_code: string;
    honey_type?: string;
    farmer_name?: string;
    trace_source: string;
    device_type?: string;
    is_authenticated: boolean;
    created_at: string;
}

export interface PaymentTransaction {
    id: string;
    order_number?: string;
    payment_method: string;
    amount_kes: number;
    status: string;
    created_at: string;
    customer_email?: string;
}

export interface AccountRecord {
    id: string;
    email: string;
    full_name?: string;
    first_name?: string;
    last_name?: string;
    phone?: string;
    region?: string;
    farm_name?: string;
    occupation?: string;
    user_role_type?: string;
    heard_from?: string;
    account_type: string;
    verification_status: string;
    is_active: boolean;
    created_at: string;
}

export interface InvoiceRecord {
    id: string;
    invoice_number: string;
    order_number?: string;
    customer_email?: string;
    total_kes: number;
    status: string;
    created_at: string;
}

const TEST_EMAIL_DOMAINS = new Set([
    'example.com',
    'example.org',
    'example.net',
    'test.com',
    'test.local',
    'mailinator.com',
    'localhost',
]);

const TEST_EMAIL_PREFIXES = ['test', 'demo', 'mock', 'dummy', 'smoke', 'e2e', 'seed', 'fake', 'qa-test', 'qa_test', 'sandbox'];
const TEST_CODE_PREFIXES = ['test-', 'test_', 'demo-', 'demo_', 'mock-', 'mock_', 'seed-', 'seed_', 'smoke-', 'smoke_', 'e2e-', 'e2e_', 'dummy-', 'dummy_', 'fake-', 'fake_', 'sim-', 'sim_'];
const TEST_EXACT_LABELS = new Set([
    'test', 'test user', 'test customer', 'test buyer', 'test order', 'test farmer', 'test apiary', 'test hive', 'test product',
    'demo', 'demo user', 'demo customer', 'demo buyer', 'demo order', 'demo farmer', 'demo apiary',
    'mock', 'mock keeper', 'mock farm', 'mock order', 'mock user',
    'fake', 'fake user', 'fake order', 'fake customer',
    'dummy', 'dummy user', 'dummy order', 'sample', 'sample order', 'sample user',
    'john doe', 'jane doe', 'test account',
]);
const TEST_PHONES = new Set(['0700000000', '254700000000', '+254700000000', '0000000000', '1234567890', '+254712345678', '0712345678']);
const TEST_TOKEN_REGEX = /\b(fake\s+order|test\s+order|demo\s+order|dummy\s+order|mock\s+order|smoke\s+test|e2e\s+test|simulated\s+payment|sandbox\s+test)\b/i;

export function isTestAdminRecord(record: any): boolean {
    if (!record || typeof record !== 'object') return false;
    if (record.is_test === true || record.is_demo === true || record.is_simulated === true || record.is_mock === true) return true;

    const statusFields = [
        record.status,
        record.payment_status,
        record.payment_method,
        record.payment_provider,
        record.channel,
    ];
    for (const raw of statusFields) {
        const s = String(raw || '').trim().toLowerCase();
        if (!s) continue;
        if (s === 'test' || s === 'mock' || s === 'fake' || s === 'simulated' || s === 'sandbox' || s === 'demo') {
            return true;
        }
    }

    const emailFields = [
        record.email,
        record.farmer_email,
        record.customer_email,
        record.user_email,
        record.shipping_address?.email,
    ];
    for (const raw of emailFields) {
        const email = String(raw || '').trim().toLowerCase();
        if (!email) continue;
        const [local, domain = ''] = email.split('@');
        if (
            TEST_EMAIL_DOMAINS.has(domain) ||
            domain.endsWith('.test') ||
            domain.endsWith('.example') ||
            domain.endsWith('.invalid')
        ) {
            return true;
        }
        if (
            TEST_EMAIL_PREFIXES.some(
                (p) =>
                    local === p ||
                    local.startsWith(`${p}.`) ||
                    local.startsWith(`${p}_`) ||
                    local.startsWith(`${p}-`) ||
                    local.startsWith(`${p}+`) ||
                    new RegExp(`^${p}\\d+$`).test(local)
            ) ||
            local.startsWith('testuser') ||
            local.startsWith('demouser') ||
            local.startsWith('fakeuser')
        ) {
            return true;
        }
    }

    const phoneFields = [
        record.phone,
        record.customer_phone,
        record.shipping_address?.phone,
    ];
    for (const raw of phoneFields) {
        const normalizedPhone = String(raw || '').replace(/[\s\-()]/g, '');
        if (normalizedPhone && TEST_PHONES.has(normalizedPhone)) {
            return true;
        }
    }

    const labelFields = [
        record.batch_code,
        record.hive_code,
        record.order_number,
        record.invoice_number,
        record.mpesa_receipt_number,
        record.transaction_id,
        record.reference,
        record.payment_reference,
        record.name,
        record.full_name,
        record.customer_name,
        record.shipping_address?.full_name,
        record.shipping_address?.name,
        record.farmer_name,
        record.apiary_name,
        record.farm_name,
        record.title,
        record.subject,
    ];
    for (const raw of labelFields) {
        const s = String(raw || '').trim().toLowerCase();
        if (!s) continue;
        if (TEST_EXACT_LABELS.has(s)) return true;
        if (TEST_CODE_PREFIXES.some((p) => s.startsWith(p))) return true;
        if (TEST_TOKEN_REGEX.test(s)) return true;
    }

    const noteFields = [record.notes, record.message, record.description];
    for (const raw of noteFields) {
        const s = String(raw || '').trim();
        if (s && TEST_TOKEN_REGEX.test(s)) return true;
    }

    return false;
}

export function stripTestAdminRecords<T>(rows: T[] | null | undefined): T[] {
    if (!Array.isArray(rows)) return [];
    return rows.filter((row) => !isTestAdminRecord(row));
}

export const adminService = {
    // ============== SYNC & LIVE STATUS ==============
    syncAll: async () => {
        const configuredClients = getAllSupabaseClients().map((c) => c.label);
        const [syncRes, statsRes] = await Promise.allSettled([
            apiPost<any>('/admin/sync-all', {}),
            apiGet<any>('/admin/stats'),
        ]);

        const syncData = syncRes.status === 'fulfilled' ? syncRes.value : null;
        const statsData = statsRes.status === 'fulfilled' ? statsRes.value : null;

        if (syncData || statsData) {
            return {
                ...(syncData || {}),
                status: 'synced',
                synced_at: statsData?.synced_at || syncData?.synced_at || new Date().toISOString(),
                stats: {
                    ...(syncData?.stats || {}),
                    ...(statsData || {}),
                },
                live_status: {
                    api_online: true,
                    beeyield_synced: syncRes.status === 'fulfilled',
                    unified_stats_synced: statsRes.status === 'fulfilled',
                    configured_projects: statsData?.configured_projects || configuredClients,
                    client_backends: configuredClients,
                },
            };
        }

        // Direct multi-project Supabase fallback live status
        const fallbackStats = await adminService.getDashboardStats();
        return {
            status: 'synced_fallback',
            synced_at: new Date().toISOString(),
            stats: fallbackStats || {},
            live_status: {
                api_online: false,
                beeyield_synced: false,
                unified_stats_synced: Boolean(fallbackStats),
                configured_projects: configuredClients,
                client_backends: configuredClients,
            },
        };
    },

    // ============== ORDERS ==============
    getOrders: async () => {
        try {
            return stripTestAdminRecords(await apiGet<any[]>('/admin/orders'));
        } catch (error) {
            console.warn("Failed to fetch orders via API, falling back across Supabase clients", error);
            return stripTestAdminRecords(
                await queryMergedAcrossAllClients('orders', { dedupeKeys: ['id', 'order_number'] }),
            );
        }
    },

    updateOrderStatus: async (orderId: string, status: string) => {
        try {
            return await apiPut<any>(`/admin/orders/${orderId}/status`, { status });
        } catch {
            return await updateAcrossAllClients(['orders'], orderId, { status });
        }
    },

    deleteOrder: async (orderId: string) => {
        try {
            return await apiDelete<any>(`/admin/orders/${orderId}`);
        } catch {
            return await deleteAcrossAllClients(['orders'], orderId);
        }
    },

    // ============== NEWSLETTER ==============
    getNewsletterSubscribers: async () => {
        try {
            return stripTestAdminRecords(await apiGet<any[]>('/admin/newsletter'));
        } catch (error) {
            console.warn("Failed to fetch newsletter via API, falling back across Supabase clients", error);
            return stripTestAdminRecords(
                await queryMergedAcrossAllClients('newsletter_subscribers', { dedupeKeys: ['email', 'id'] }),
            );
        }
    },

    deleteNewsletterSubscriber: async (id: string) => {
        try {
            return await apiDelete<any>(`/admin/newsletter/${id}`);
        } catch {
            return await deleteAcrossAllClients(['newsletter_subscribers'], id);
        }
    },

    // ============== PRODUCTS ==============
    getProducts: async () => {
        try {
            return stripTestAdminRecords(await apiGet<any[]>('/admin/products'));
        } catch (error) {
            console.warn("Failed to fetch products via API, falling back across Supabase clients", error);
            const [products, variants] = await Promise.all([
                queryMergedAcrossAllClients('products', { selectExpr: '*, product_variants(*)', dedupeKeys: ['id'] }),
                queryMergedAcrossAllClients('product_variants', { dedupeKeys: ['id'] }),
            ]);
            const byProduct = new Map<string, any[]>();
            for (const v of variants) {
                const pid = String(v?.product_id || '');
                if (pid) {
                    const list = byProduct.get(pid) || [];
                    list.push(v);
                    byProduct.set(pid, list);
                }
            }
            return stripTestAdminRecords(
                products.map((p) => ({
                    ...p,
                    variants: p.variants || p.product_variants || byProduct.get(String(p.id)) || [],
                })),
            );
        }
    },

    createProduct: async (productData: ProductInput) => {
        try {
            return await apiPost<any>('/admin/products', productData);
        } catch (error) {
            console.warn("Failed to create product via API, falling back to direct Supabase", error);
            const { variants, ...pData } = productData as any;
            const data = await insertAcrossPrimaryClient('products', pData);
            if (variants && data?.id) {
                const client = supabaseShop || supabase;
                if (client) {
                    const variantsWithId = variants.map((v: any) => ({ ...v, product_id: data.id }));
                    await client.from('product_variants').insert(variantsWithId);
                }
            }
            return data;
        }
    },

    updateProduct: async (id: string, productData: ProductInput) => {
        try {
            return await apiPut<any>(`/admin/products/${id}`, productData);
        } catch {
            const { variants, ...pData } = productData as any;
            const data = await updateAcrossAllClients(['products'], id, pData);
            if (variants) {
                await deleteAcrossAllClients(['product_variants'], id, 'product_id').catch(() => null);
                const client = supabaseShop || supabase;
                if (client) {
                    const variantsWithId = variants.map((v: any) => ({ ...v, product_id: id }));
                    await client.from('product_variants').insert(variantsWithId);
                }
            }
            return data;
        }
    },

    deleteProduct: async (id: string) => {
        try {
            return await apiDelete<any>(`/admin/products/${id}`);
        } catch {
            await updateAcrossAllClients(['products'], id, { is_active: false });
            return { success: true };
        }
    },

    // ============== BEEYIELD LIVE MULTI-TENANT OVERVIEW ==============
    getBeeYieldOverview: async () => {
        try {
            const raw = await apiGet<{
                configured: boolean;
                synced_at?: string;
                users: any[];
                farmers: any[];
                apiaries: any[];
                hives: any[];
                harvests: any[];
                batches: any[];
                stats: {
                    total_users: number;
                    total_farmers: number;
                    total_apiaries: number;
                    total_hives: number;
                    total_harvests: number;
                    total_batches: number;
                    total_honey_kg: number;
                    total_acres?: number;
                    new_signups_7d: number;
                };
            }>('/admin/beeyield-overview');
            if (!raw) return null;
            const users = stripTestAdminRecords(raw.users);
            const farmers = stripTestAdminRecords(raw.farmers);
            const apiaries = stripTestAdminRecords(raw.apiaries);
            const hives = stripTestAdminRecords(raw.hives);
            const harvests = stripTestAdminRecords(raw.harvests);
            const batches = stripTestAdminRecords(raw.batches);
            return {
                ...raw,
                users,
                farmers,
                apiaries,
                hives,
                harvests,
                batches,
                stats: {
                    ...raw.stats,
                    total_users: users.length,
                    total_farmers: farmers.length,
                    total_apiaries: apiaries.length,
                    total_hives: hives.length,
                    total_harvests: harvests.length,
                    total_batches: batches.length,
                },
            };
        } catch (error) {
            console.warn("Failed to fetch BeeYield admin overview:", error);
            return null;
        }
    },

    // ============== HONEY BATCHES ==============
    getBatches: async () => {
        try {
            return stripTestAdminRecords(await apiGet<any[]>('/admin/batches'));
        } catch (error) {
            console.warn("Failed to fetch canonical batches via API, falling back across Supabase clients", error);
            return stripTestAdminRecords(
                await queryMergedAcrossAllClients('honey_batches', { dedupeKeys: ['batch_code', 'id'] }),
            );
        }
    },

    createBatch: async (batchData: HoneyBatchInput) => {
        try {
            return await apiPost<any>('/admin/batches', batchData);
        } catch (apiError) {
            if (!beeyieldSupabase) throw apiError;
            return await sbInsertWithRetry(beeyieldSupabase, 'honey_batches', batchData as any);
        }
    },

    updateBatch: async (id: string, batchData: Partial<HoneyBatchInput>) => {
        try {
            return await apiPut<any>(`/admin/batches/${id}`, batchData);
        } catch (apiError) {
            return await updateAcrossAllClients(['honey_batches'], id, batchData as any).catch(() => {
                throw apiError;
            });
        }
    },

    deleteBatch: async (id: string) => {
        try {
            return await apiDelete<any>(`/admin/batches/${id}`);
        } catch (apiError) {
            return await deleteAcrossAllClients(['honey_batches'], id).catch(() => {
                throw apiError;
            });
        }
    },

    // ============== FARMERS ==============
    getFarmers: async () => {
        try {
            return stripTestAdminRecords(await apiGet<any[]>('/admin/farmers'));
        } catch {
            return stripTestAdminRecords(
                await queryMergedAcrossAllClients('farmers', { dedupeKeys: ['id', 'email'] }),
            );
        }
    },

    createFarmer: async (farmerData: any) => {
        try {
            return await apiPost<any>('/admin/farmers', farmerData);
        } catch (apiError) {
            if (!beeyieldSupabase) throw apiError;
            const { user_id, farmer_record_id, original_email, ...cleanData } = farmerData || {};
            const payload = user_id ? { ...cleanData, user_id } : cleanData;
            return await sbInsertWithRetry(beeyieldSupabase, 'farmers', payload);
        }
    },

    updateFarmer: async (id: string, data: any) => {
        try {
            return await apiPut<any>(`/admin/farmers/${id}`, data);
        } catch (apiError) {
            if (!beeyieldSupabase) throw apiError;
            const { user_id, farmer_record_id, original_email, ...rest } = data || {};
            const profilePayload: Record<string, any> = {
                full_name: rest.name || rest.full_name,
                phone: rest.phone,
                email: rest.email || undefined,
                id_number: rest.id_number,
                county: rest.county,
                region: rest.region,
                bio: rest.story ?? rest.bio,
            };
            let updatedProfile: any = null;
            let updatedFarmer: any = null;
            try {
                updatedProfile = await sbUpdateWithRetry(beeyieldSupabase, 'profiles', 'id', user_id || id, profilePayload);
            } catch {
                // Ignore profile fallback failure if this is a farmers-only row
            }
            try {
                updatedFarmer = await sbUpdateWithRetry(beeyieldSupabase, 'farmers', 'id', farmer_record_id || id, rest);
            } catch {
                // Ignore farmers fallback failure if this is a profiles-only user
            }
            if (updatedProfile || updatedFarmer) {
                return { id, ...(updatedProfile || {}), ...(updatedFarmer || {}) };
            }
            throw apiError;
        }
    },

    deleteFarmer: async (id: string) => {
        try {
            return await apiDelete<any>(`/admin/farmers/${id}`);
        } catch (apiError) {
            return await deleteAcrossAllClients(['farmers'], id).catch(() => {
                throw apiError;
            });
        }
    },

    // ============== STOCK MOVEMENTS ==============
    getStockMovements: async () => {
        try {
            return stripTestAdminRecords(await apiGet<any[]>('/admin/stock-movements'));
        } catch {
            return stripTestAdminRecords(await queryMergedAcrossAllClients('stock_movements'));
        }
    },

    createStockMovement: async (data: any) => {
        try {
            return await apiPost<any>('/admin/stock-movements', data);
        } catch {
            return await insertAcrossPrimaryClient('stock_movements', data);
        }
    },

    // ============== APIARIES & HIVES ==============
    getApiaries: async () => {
        try {
            return stripTestAdminRecords(await apiGet<any[]>('/admin/apiaries'));
        } catch {
            return stripTestAdminRecords(
                await queryMergedAcrossAllClients('apiaries', { selectExpr: '*', dedupeKeys: ['id'] }),
            );
        }
    },

    getHives: async () => {
        try {
            return stripTestAdminRecords(await apiGet<any[]>('/admin/hives'));
        } catch {
            return stripTestAdminRecords(
                await queryMergedAcrossAllClients('hives', { selectExpr: '*', dedupeKeys: ['id'] }),
            );
        }
    },

    createApiary: async (data: any) => {
        try {
            return await apiPost<any>('/admin/apiaries', data);
        } catch {
            return await insertAcrossPrimaryClient('apiaries', data);
        }
    },

    updateApiary: async (id: string, data: any) => {
        try {
            return await apiPut<any>(`/admin/apiaries/${id}`, data);
        } catch {
            return await updateAcrossAllClients(['apiaries'], id, data);
        }
    },

    deleteApiary: async (id: string) => {
        try {
            return await apiDelete<any>(`/admin/apiaries/${id}`);
        } catch {
            return await deleteAcrossAllClients(['apiaries'], id);
        }
    },

    createHive: async (data: any) => {
        try {
            return await apiPost<any>('/admin/hives', data);
        } catch {
            return await insertAcrossPrimaryClient('hives', data);
        }
    },

    updateHive: async (id: string, data: any) => {
        try {
            return await apiPut<any>(`/admin/hives/${id}`, data);
        } catch {
            return await updateAcrossAllClients(['hives'], id, data);
        }
    },

    deleteHive: async (id: string) => {
        try {
            return await apiDelete<any>(`/admin/hives/${id}`);
        } catch {
            return await deleteAcrossAllClients(['hives'], id);
        }
    },

    // ============== HARVESTS ==============
    getHarvests: async () => {
        try {
            return stripTestAdminRecords(await apiGet<any[]>('/admin/harvests'));
        } catch {
            return stripTestAdminRecords(
                await queryMergedAcrossAllClients('harvests', { orderCol: 'harvest_date', dedupeKeys: ['id'] }),
            );
        }
    },

    createHarvest: async (data: any) => {
        try {
            return await apiPost<any>('/admin/harvests', data);
        } catch {
            return await insertAcrossPrimaryClient('harvests', data);
        }
    },

    updateHarvest: async (id: string, data: any) => {
        try {
            return await apiPut<any>(`/admin/harvests/${id}`, data);
        } catch {
            return await updateAcrossAllClients(['harvests'], id, data);
        }
    },

    deleteHarvest: async (id: string) => {
        try {
            return await apiDelete<any>(`/admin/harvests/${id}`);
        } catch {
            return await deleteAcrossAllClients(['harvests'], id);
        }
    },

    // ============== POLLINATION ==============
    getPollinationRequests: async () => {
        try {
            return stripTestAdminRecords(await apiGet<any[]>('/admin/pollination'));
        } catch {
            const [requestsRows, contractsRows] = await Promise.all([
                queryMergedAcrossAllClients('pollination_requests', { dedupeKeys: ['id'] }),
                queryMergedAcrossAllClients('pollination_contracts', { dedupeKeys: ['id'] }),
            ]);
            const seen = new Set<string>();
            const merged: any[] = [];
            for (const row of requestsRows) {
                const norm = normalizePollinationFallbackRow(row, 'pollination_requests');
                const key = String(norm.id || '');
                if (!key || !seen.has(key)) {
                    if (key) seen.add(key);
                    merged.push(norm);
                }
            }
            for (const row of contractsRows) {
                const norm = normalizePollinationFallbackRow(row, 'pollination_contracts');
                const key = String(norm.id || '');
                if (!key || !seen.has(key)) {
                    if (key) seen.add(key);
                    merged.push(norm);
                }
            }
            return stripTestAdminRecords(merged);
        }
    },

    updatePollinationRequestStatus: async (id: string, status: string) => {
        try {
            return await apiPut<any>(`/admin/pollination/${id}/status`, { status });
        } catch {
            return await updateAcrossAllClients(['pollination_requests', 'pollination_contracts'], id, { status });
        }
    },

    deletePollinationRequest: async (id: string) => {
        try {
            return await apiDelete<any>(`/admin/pollination/${id}`);
        } catch {
            return await deleteAcrossAllClients(['pollination_requests', 'pollination_contracts'], id);
        }
    },

    // ============== CONTACT ==============
    getContactRequests: async () => {
        try {
            return stripTestAdminRecords(await apiGet<any[]>('/admin/contact'));
        } catch {
            const [submissions, messages] = await Promise.all([
                queryMergedAcrossAllClients('contact_submissions', { dedupeKeys: ['id'] }),
                queryMergedAcrossAllClients('contact_messages', { dedupeKeys: ['id'] }),
            ]);
            const seen = new Set<string>();
            const merged: any[] = [];
            for (const row of submissions) {
                const norm = normalizeContactFallbackRow(row, 'contact_submissions');
                const key = String(norm.id || '');
                if (!key || !seen.has(key)) {
                    if (key) seen.add(key);
                    merged.push(norm);
                }
            }
            for (const row of messages) {
                const norm = normalizeContactFallbackRow(row, 'contact_messages');
                const key = String(norm.id || '');
                if (!key || !seen.has(key)) {
                    if (key) seen.add(key);
                    merged.push(norm);
                }
            }
            return stripTestAdminRecords(
                merged.sort((a, b) => String(b?.created_at || '').localeCompare(String(a?.created_at || ''))),
            );
        }
    },

    updateContactRequestStatus: async (id: string, status: string) => {
        try {
            return await apiPut<any>(`/admin/contact/${id}/status`, { status });
        } catch {
            return await updateAcrossAllClients(['contact_submissions', 'contact_messages'], id, { status });
        }
    },

    deleteContactRequest: async (id: string) => {
        try {
            return await apiDelete<any>(`/admin/contact/${id}`);
        } catch {
            return await deleteAcrossAllClients(['contact_submissions', 'contact_messages'], id);
        }
    },

    // ============== ACTIVITY LOGS ==============
    getActivityLogs: async (filters: any = {}) => {
        const queryParams = new URLSearchParams(
            Object.entries(filters || {}).reduce((acc: Record<string, string>, [k, v]) => {
                if (v !== undefined && v !== null && v !== '') acc[k] = String(v);
                return acc;
            }, {}),
        ).toString();
        try {
            return stripTestAdminRecords(await apiGet<any[]>(`/admin/activity-logs${queryParams ? `?${queryParams}` : ''}`));
        } catch {
            return stripTestAdminRecords(await queryMergedAcrossAllClients('activity_logs'));
        }
    },

    getActivityStats: async (days: number = 30) => {
        try {
            return await apiGet<any>(`/admin/activity-logs/stats?days=${days}`);
        } catch {
            const logs = stripTestAdminRecords(await queryMergedAcrossAllClients('activity_logs'));
            const by_type: Record<string, number> = {};
            const by_action: Record<string, number> = {};
            for (const log of logs) {
                const t = log.activity_type || 'other';
                const a = log.action || 'event';
                by_type[t] = (by_type[t] || 0) + 1;
                by_action[a] = (by_action[a] || 0) + 1;
            }
            return { total_activities: logs.length, by_type, by_action, period_days: days };
        }
    },

    logActivity: async (activity: any) => {
        try {
            return await apiPost<any>('/admin/activity-logs', activity);
        } catch {
            try {
                return await insertAcrossPrimaryClient('activity_logs', activity);
            } catch {
                return null;
            }
        }
    },

    // ============== DASHBOARD STATS ==============
    getDashboardStats: async () => {
        try {
            return await apiGet<any>('/admin/stats');
        } catch (error) {
            console.warn("Dashboard stats API failed, aggregating across Supabase clients", error);
            try {
                const [
                    orders,
                    products,
                    profiles,
                    apiaries,
                    hives,
                    farmers,
                    harvests,
                    subscribers,
                    contacts,
                    pollination,
                    applications,
                ] = await Promise.all([
                    queryMergedAcrossAllClients('orders', { dedupeKeys: ['id', 'order_number'] }),
                    queryMergedAcrossAllClients('products'),
                    queryMergedAcrossAllClients('profiles', { dedupeKeys: ['id', 'email'] }),
                    queryMergedAcrossAllClients('apiaries'),
                    queryMergedAcrossAllClients('hives'),
                    queryMergedAcrossAllClients('farmers'),
                    queryMergedAcrossAllClients('harvests', { orderCol: 'harvest_date' }),
                    queryMergedAcrossAllClients('newsletter_subscribers', { dedupeKeys: ['email', 'id'] }),
                    queryMergedAcrossAllClients('contact_submissions'),
                    queryMergedAcrossAllClients('pollination_requests'),
                    queryMergedAcrossAllClients('job_applications'),
                ]);

                const realOrders = stripTestAdminRecords(orders);
                const pendingOrders = realOrders.filter((o) =>
                    ['pending', 'processing'].includes(String(o?.status || 'pending').toLowerCase()),
                ).length;
                const totalRevenue = realOrders
                    .filter((o) => !['cancelled', 'canceled', 'refunded', 'failed'].includes(String(o?.status || '').toLowerCase()))
                    .reduce((sum, o) => sum + (Number(o?.total_kes ?? o?.total_amount ?? o?.total ?? 0) || 0), 0);
                const totalHoneyKg = stripTestAdminRecords(harvests).reduce(
                    (sum, h) => sum + (Number(h?.quantity_kg ?? h?.weight_kg ?? 0) || 0),
                    0,
                );
                const totalAcres = stripTestAdminRecords(pollination).reduce(
                    (sum, p) => sum + (Number(p?.acres ?? p?.farm_size_acres ?? 0) || 0),
                    0,
                );

                return {
                    total_subscribers: stripTestAdminRecords(subscribers).length,
                    total_contacts: stripTestAdminRecords(contacts).length,
                    total_pollination_requests: stripTestAdminRecords(pollination).length,
                    total_applications: stripTestAdminRecords(applications).length,
                    total_orders: realOrders.length,
                    pending_orders: pendingOrders,
                    total_products: stripTestAdminRecords(products).length,
                    total_users: stripTestAdminRecords(profiles).length,
                    total_apiaries: stripTestAdminRecords(apiaries).length,
                    total_hives: stripTestAdminRecords(hives).length,
                    total_farmers: stripTestAdminRecords(farmers).length,
                    total_harvests: stripTestAdminRecords(harvests).length,
                    total_revenue_kes: totalRevenue,
                    total_honey_kg: totalHoneyKg,
                    total_acres: totalAcres,
                    category_counts: { honey: stripTestAdminRecords(products).length, learn: 0, sensors: 0 },
                };
            } catch (innerError) {
                console.error("Deep stats calculation failed:", innerError);
                return null;
            }
        }
    },

    // ============== USER MANAGEMENT ==============
    getUsers: async () => {
        try {
            return stripTestAdminRecords(await apiGet<any[]>('/admin/users'));
        } catch (error) {
            console.warn("Failed to fetch admin users via API, falling back across Supabase clients:", error);
            return stripTestAdminRecords(
                await queryMergedAcrossAllClients('profiles', { dedupeKeys: ['id', 'email'] }),
            );
        }
    },

    createUser: async (userData: any) => {
        return await apiPost<any>('/admin/users', userData);
    },

    updateUserRole: async (userId: string, role: string) => {
        try {
            return await apiPut<any>(`/admin/users/${userId}/role`, { role });
        } catch {
            return await updateAcrossAllClients(['profiles'], userId, { role });
        }
    },

    deleteUser: async (userId: string) => {
        return await apiDelete<any>(`/admin/users/${userId}`);
    },

    updateUser: async (userId: string, userData: any) => {
        try {
            return await apiPut<any>(`/admin/users/${userId}`, userData);
        } catch {
            return await updateAcrossAllClients(['profiles'], userId, userData);
        }
    },

    // ============== JOB MANAGEMENT ==============
    getJobs: async () => {
        try {
            return stripTestAdminRecords(await apiGet<any[]>('/admin/jobs'));
        } catch {
            return stripTestAdminRecords(await queryMergedAcrossAllClients('jobs'));
        }
    },

    createJob: async (jobData: any) => {
        try {
            return await apiPost<any>('/admin/jobs', jobData);
        } catch {
            return await insertAcrossPrimaryClient('jobs', jobData);
        }
    },

    updateJob: async (id: string, jobData: any) => {
        try {
            return await apiPut<any>(`/admin/jobs/${id}`, jobData);
        } catch {
            return await updateAcrossAllClients(['jobs'], id, jobData);
        }
    },

    deleteJob: async (id: string) => {
        try {
            return await apiDelete<any>(`/admin/jobs/${id}`);
        } catch {
            return await deleteAcrossAllClients(['jobs'], id);
        }
    },

    getApplications: async () => {
        try {
            return stripTestAdminRecords(await apiGet<any[]>('/admin/applications'));
        } catch {
            const [apps, contacts] = await Promise.all([
                queryMergedAcrossAllClients('job_applications', { selectExpr: '*, jobs(title)', dedupeKeys: ['id'] }),
                queryMergedAcrossAllClients('contact_submissions', { dedupeKeys: ['id'] }),
            ]);
            const normalizedApps = apps.map((a) => normalizeApplicationFallbackRow(a, 'job_applications'));
            const careerContacts = contacts
                .filter((c) => String(c?.inquiry_type || '').toLowerCase() === 'careers')
                .map((c) => normalizeApplicationFallbackRow(c, 'contact_submissions'));
            return stripTestAdminRecords([...normalizedApps, ...careerContacts]);
        }
    },

    updateApplicationStatus: async (id: string, status: string) => {
        try {
            return await apiPut<any>(`/admin/applications/${id}/status`, { status });
        } catch {
            return await updateAcrossAllClients(['job_applications', 'contact_submissions'], id, { status });
        }
    },

    deleteApplication: async (id: string) => {
        try {
            return await apiDelete<any>(`/admin/applications/${id}`);
        } catch {
            return await deleteAcrossAllClients(['job_applications', 'contact_submissions'], id);
        }
    },

    getResumeSignedUrl: async (resumePath: string) => {
        const clients = getAllSupabaseClients();
        if (clients.length === 0) throw new Error("Supabase not initialized");
        let lastError: any = null;
        for (const { client } of clients) {
            try {
                const { data, error } = await client.storage
                    .from('resumes')
                    .createSignedUrl(resumePath, 3600);
                if (!error && data?.signedUrl) return data.signedUrl;
                lastError = error;
            } catch (err) {
                lastError = err;
            }
        }
        throw lastError || new Error("Could not create resume signed URL");
    },

    // ============== EXTENDED DASHBOARD ==============
    getGeneratedDocuments: async (filters: any = {}) => {
        const queryParams = new URLSearchParams(filters).toString();
        try {
            return stripTestAdminRecords(await apiGet<any[]>(`/admin/documents${queryParams ? `?${queryParams}` : ''}`));
        } catch {
            return stripTestAdminRecords(await queryMergedAcrossAllClients('generated_documents'));
        }
    },

    getDocumentStats: async (days: number = 30) => {
        try {
            return await apiGet<any>(`/admin/documents/stats?days=${days}`);
        } catch {
            const docs = stripTestAdminRecords(await queryMergedAcrossAllClients('generated_documents'));
            const by_format: Record<string, number> = {};
            const by_type: Record<string, number> = {};
            const by_category: Record<string, number> = {};
            let total_downloads = 0;
            for (const d of docs) {
                const fmt = String(d.file_format || 'pdf').toLowerCase();
                by_format[fmt] = (by_format[fmt] || 0) + 1;
                by_type[d.document_type || 'other'] = (by_type[d.document_type || 'other'] || 0) + 1;
                by_category[d.category || 'other'] = (by_category[d.category || 'other'] || 0) + 1;
                total_downloads += Number(d.download_count || 0);
            }
            return { total_documents: docs.length, total_downloads, by_type, by_format, by_category, period_days: days };
        }
    },

    getHistory: async (filters: any = {}) => {
        const queryParams = new URLSearchParams(filters).toString();
        try {
            return stripTestAdminRecords(await apiGet<any[]>(`/admin/history${queryParams ? `?${queryParams}` : ''}`));
        } catch {
            const [tracing, traceLogs] = await Promise.all([
                queryMergedAcrossAllClients('tracing_history'),
                queryMergedAcrossAllClients('trace_logs'),
            ]);
            return stripTestAdminRecords([...tracing, ...traceLogs]);
        }
    },

    getHistoryStats: async (days: number = 30) => {
        try {
            return await apiGet<any>(`/admin/history/stats?days=${days}`);
        } catch {
            const traces = await adminService.getHistory({ days });
            const by_source: Record<string, number> = {};
            const batches = new Set<string>();
            let authenticated_traces = 0;
            for (const t of traces) {
                const src = t.trace_source || 'web';
                by_source[src] = (by_source[src] || 0) + 1;
                if (t.batch_code) batches.add(t.batch_code);
                if (t.is_authenticated) authenticated_traces += 1;
            }
            return {
                total_traces: traces.length,
                unique_batches: batches.size,
                authenticated_traces,
                anonymous_traces: traces.length - authenticated_traces,
                by_source,
                period_days: days,
            };
        }
    },

    getPaymentTransactions: async (filters: any = {}) => {
        const queryParams = new URLSearchParams(filters).toString();
        try {
            return stripTestAdminRecords(await apiGet<any[]>(`/admin/payments${queryParams ? `?${queryParams}` : ''}`));
        } catch {
            const [txs, orders] = await Promise.all([
                queryMergedAcrossAllClients('payment_transactions'),
                queryMergedAcrossAllClients('orders', { dedupeKeys: ['id', 'order_number'] }),
            ]);
            const seenOrders = new Set(txs.map((t) => String(t?.order_number || '').toLowerCase()).filter(Boolean));
            const orderPayments = orders
                .filter((o) => ['paid', 'completed', 'succeeded', 'success', 'delivered'].includes(String(o?.payment_status || o?.status || '').toLowerCase()))
                .filter((o) => !seenOrders.has(String(o?.order_number || '').toLowerCase()))
                .map((o) => ({
                    id: `order-pay-${o.id}`,
                    order_number: o.order_number || String(o.id || '').slice(0, 12),
                    payment_method: o.payment_method || 'mpesa',
                    amount_kes: Number(o.total_kes ?? o.total_amount ?? o.total ?? 0) || 0,
                    amount: Number(o.total_kes ?? o.total_amount ?? o.total ?? 0) || 0,
                    status: 'completed',
                    customer_email: o.customer_email || o.email || o.shipping_address?.email || '',
                    created_at: o.created_at,
                }));
            return stripTestAdminRecords([...txs, ...orderPayments]);
        }
    },

    getPaymentStats: async (days: number = 30) => {
        try {
            return await apiGet<any>(`/admin/payments/stats?days=${days}`);
        } catch {
            const payments = await adminService.getPaymentTransactions({ days });
            const amount_by_method: Record<string, number> = {};
            const by_method: Record<string, number> = {};
            const by_status: Record<string, number> = {};
            let total_amount_kes = 0;
            let successful_amount_kes = 0;
            for (const p of payments) {
                const m = String(p.payment_method || 'unknown').toLowerCase();
                const s = String(p.status || 'unknown').toLowerCase();
                const amt = Number(p.amount_kes ?? p.amount ?? 0) || 0;
                by_method[m] = (by_method[m] || 0) + 1;
                amount_by_method[m] = (amount_by_method[m] || 0) + amt;
                by_status[s] = (by_status[s] || 0) + 1;
                total_amount_kes += amt;
                if (['completed', 'paid', 'succeeded', 'success'].includes(s)) successful_amount_kes += amt;
            }
            return {
                total_transactions: payments.length,
                total_amount_kes,
                successful_amount_kes,
                by_method,
                amount_by_method,
                by_status,
                average_transaction_kes: payments.length ? total_amount_kes / payments.length : 0,
                period_days: days,
            };
        }
    },

    getAccountRegistry: async (filters: any = {}) => {
        const queryParams = new URLSearchParams(filters).toString();
        try {
            return stripTestAdminRecords(await apiGet<any[]>(`/admin/accounts${queryParams ? `?${queryParams}` : ''}`));
        } catch {
            return stripTestAdminRecords(
                await queryMergedAcrossAllClients('profiles', { dedupeKeys: ['id', 'email'] }),
            );
        }
    },

    getAccountStats: async (days: number = 30) => {
        try {
            return await apiGet<any>(`/admin/accounts/stats?days=${days}`);
        } catch {
            const accounts = await adminService.getAccountRegistry({ days });
            return {
                total_accounts: accounts.length,
                active_accounts: accounts.filter((a) => a.is_active !== false).length,
                by_type: {},
                period_days: days,
            };
        }
    },

    getInvoiceRegistry: async (filters: any = {}) => {
        const queryParams = new URLSearchParams(filters).toString();
        try {
            return stripTestAdminRecords(await apiGet<any[]>(`/admin/invoices${queryParams ? `?${queryParams}` : ''}`));
        } catch {
            const [invoices, invRegistry, orders] = await Promise.all([
                queryMergedAcrossAllClients('invoices', { dedupeKeys: ['invoice_number', 'id'] }),
                queryMergedAcrossAllClients('invoice_registry', { dedupeKeys: ['invoice_number', 'id'] }),
                queryMergedAcrossAllClients('orders', { dedupeKeys: ['id', 'order_number'] }),
            ]);
            const explicit = [...invoices, ...invRegistry];
            const seenOrders = new Set(explicit.map((i) => String(i?.order_number || '').toLowerCase()).filter(Boolean));
            const synthesized = orders
                .filter((o) => !seenOrders.has(String(o?.order_number || '').toLowerCase()))
                .map((o) => {
                    const st = String(o?.payment_status || o?.status || '').toLowerCase();
                    return {
                        id: `order-inv-${o.id}`,
                        invoice_number: `INV-${o.order_number || String(o.id || '').slice(0, 10)}`,
                        order_number: o.order_number || String(o.id || '').slice(0, 10),
                        customer_email: o.customer_email || o.email || o.shipping_address?.email || '',
                        total_kes: Number(o.total_kes ?? o.total_amount ?? o.total ?? 0) || 0,
                        status: ['paid', 'completed', 'succeeded', 'delivered'].includes(st) ? 'paid' : 'unpaid',
                        created_at: o.created_at,
                    };
                });
            return stripTestAdminRecords([...explicit, ...synthesized]);
        }
    },

    getInvoiceStats: async (days: number = 30) => {
        try {
            return await apiGet<any>(`/admin/invoices/stats?days=${days}`);
        } catch {
            const invoices = await adminService.getInvoiceRegistry({ days });
            let total_amount_kes = 0;
            let paid_amount_kes = 0;
            const by_status: Record<string, number> = {};
            for (const inv of invoices) {
                const st = String(inv.status || 'unpaid').toLowerCase();
                const amt = Number(inv.total_kes || 0) || 0;
                by_status[st] = (by_status[st] || 0) + 1;
                total_amount_kes += amt;
                if (st === 'paid') paid_amount_kes += amt;
            }
            return {
                total_invoices: invoices.length,
                total_amount_kes,
                paid_amount_kes,
                unpaid_amount_kes: Math.max(total_amount_kes - paid_amount_kes, 0),
                by_status,
                period_days: days,
            };
        }
    },

    getExtendedDashboardStats: async (days: number = 7) => {
        try {
            return await apiGet<any>(`/admin/dashboard-extended?days=${days}`);
        } catch {
            const [activities, documents, tracing, payments, accounts, invoices] = await Promise.all([
                adminService.getActivityStats(days),
                adminService.getDocumentStats(days),
                adminService.getHistoryStats(days),
                adminService.getPaymentStats(days),
                adminService.getAccountStats(days),
                adminService.getInvoiceStats(days),
            ]);
            return {
                period_days: days,
                activities,
                documents,
                tracing,
                payments,
                accounts,
                invoices,
                summary: {
                    total_traces_today: tracing.total_traces,
                    documents_generated: documents.total_documents,
                    revenue_kes: payments.successful_amount_kes,
                    new_accounts: accounts.total_accounts,
                },
            };
        }
    },

    // ============== LOGGING METHODS ==============
    logDocument: async (doc: any) => {
        try {
            return await apiPost<any>('/admin/documents', doc);
        } catch {
            return await insertAcrossPrimaryClient('generated_documents', doc);
        }
    },

    logHistory: async (trace: any) => {
        try {
            return await apiPost<any>('/admin/history', trace);
        } catch {
            return await insertAcrossPrimaryClient('tracing_history', trace);
        }
    },

    logTrace: async (trace: any) => {
        try {
            return await apiPost<any>('/admin/history', trace);
        } catch {
            return await insertAcrossPrimaryClient('tracing_history', trace);
        }
    },

    logPayment: async (payment: any) => {
        try {
            return await apiPost<any>('/admin/payments', payment);
        } catch {
            return await insertAcrossPrimaryClient('payment_transactions', payment);
        }
    }
};
