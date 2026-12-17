import { supabaseShop, supabaseBeeYield, supabaseCEBA } from '@/lib/supabase';

// Prioritize CEBA client for admin operations, fallback to shop if not available (though unlikely)
const supabase = supabaseCEBA || supabaseShop;
// Dedicated BeeYield client for direct fallback queries on BeeYield directory & operations tables
const beeyieldSupabase = supabaseBeeYield || supabaseCEBA || supabaseShop;
import { apiGet, apiPost, apiPut, apiDelete } from './api';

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
    // ============== SYNC ==============
    syncAll: async () => {
        try {
            return await apiPost<any>('/admin/sync-all', {});
        } catch (error) {
            console.error("Failed to sync data:", error);
            throw error;
        }
    },

    // ============== ORDERS ==============
    getOrders: async () => {
        try {
            return stripTestAdminRecords(await apiGet<any[]>('/admin/orders'));
        } catch (error) {
            console.error("Failed to fetch orders via API, falling back to direct Supabase", error);
            if (!supabase) throw new Error("Supabase not initialized", { cause: error });
            const { data, error: sbError } = await supabase
                .from('orders')
                .select('*')
                .order('created_at', { ascending: false });
            if (sbError) throw sbError;
            return stripTestAdminRecords(data || []);
        }
    },

    updateOrderStatus: async (orderId: string, status: string) => {
        if (!supabase) throw new Error("Supabase not initialized");
        const { data, error } = await supabase
            .from('orders')
            .update({ status })
            .eq('id', orderId)
            .select()
            .single();
        if (error) throw error;
        return data;
    },

    deleteOrder: async (orderId: string) => {
        if (!supabase) throw new Error("Supabase not initialized");
        const { error } = await supabase
            .from('orders')
            .delete()
            .eq('id', orderId);
        if (error) throw error;
        return { success: true };
    },

    // ============== NEWSLETTER ==============
    getNewsletterSubscribers: async () => {
        try {
            return stripTestAdminRecords(await apiGet<any[]>('/admin/newsletter'));
        } catch (error) {
            console.error("Failed to fetch newsletter via API, falling back to direct Supabase", error);
            if (!supabase) throw new Error("Supabase not initialized", { cause: error });
            const { data, error: sbError } = await supabase
                .from('newsletter_subscribers')
                .select('*')
                .order('created_at', { ascending: false });
            if (sbError) throw sbError;
            return stripTestAdminRecords(data || []);
        }
    },

    deleteNewsletterSubscriber: async (id: string) => {
        if (!supabase) throw new Error("Supabase not initialized");
        const { error } = await supabase
            .from('newsletter_subscribers')
            .delete()
            .eq('id', id);
        if (error) throw error;
        return { success: true };
    },

    // ============== PRODUCTS ==============
    getProducts: async () => {
        try {
            return stripTestAdminRecords(await apiGet<any[]>('/admin/products'));
        } catch (error) {
            console.error("Failed to fetch products via API, falling back to direct Supabase", error);
            if (!supabase) throw new Error("Supabase not initialized", { cause: error });
            const { data, error: sbError } = await supabase
                .from('products')
                .select('*, product_variants(*)');
            if (sbError) throw sbError;
            return stripTestAdminRecords(
                (data || []).map(p => ({
                    ...p,
                    variants: p.product_variants || []
                }))
            );
        }
    },

    createProduct: async (productData: ProductInput) => {
        try {
            return await apiPost<any>('/admin/products', productData);
        } catch (error) {
            console.error("Failed to create product via API, falling back to direct Supabase", error);
            if (!supabase) throw new Error("Supabase not initialized", { cause: error });
            const { variants, ...pData } = productData as any;
            const { data, error: sbError } = await supabase
                .from('products')
                .insert(pData)
                .select()
                .single();
            if (sbError) throw sbError;

            if (variants && data) {
                const variantsWithId = variants.map((v: any) => ({ ...v, product_id: data.id }));
                await supabase.from('product_variants').insert(variantsWithId);
            }
            return data;
        }
    },

    updateProduct: async (id: string, productData: ProductInput) => {
        if (!supabase) throw new Error("Supabase not initialized");
        const { variants, ...pData } = productData as any;
        const { data, error } = await supabase
            .from('products')
            .update(pData)
            .eq('id', id)
            .select()
            .single();
        if (error) throw error;

        if (variants) {
            await supabase.from('product_variants').delete().eq('product_id', id);
            const variantsWithId = variants.map((v: any) => ({ ...v, product_id: id }));
            await supabase.from('product_variants').insert(variantsWithId);
        }
        return data;
    },

    deleteProduct: async (id: string) => {
        if (!supabase) throw new Error("Supabase not initialized");
        const { error } = await supabase
            .from('products')
            .update({ is_active: false })
            .eq('id', id);
        if (error) throw error;
        return { success: true };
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
            console.warn("Failed to fetch canonical batches via API, returning empty list", error);
            return [];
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
            if (!beeyieldSupabase) throw apiError;
            return await sbUpdateWithRetry(beeyieldSupabase, 'honey_batches', 'id', id, batchData as any);
        }
    },

    deleteBatch: async (id: string) => {
        try {
            return await apiDelete<any>(`/admin/batches/${id}`);
        } catch (apiError) {
            if (!beeyieldSupabase) throw apiError;
            const { error } = await beeyieldSupabase.from('honey_batches').delete().eq('id', id);
            if (error) throw error;
            return { success: true };
        }
    },

    // ============== FARMERS ==============
    getFarmers: async () => {
        try {
            return stripTestAdminRecords(await apiGet<any[]>('/admin/farmers'));
        } catch (error) {
            if (!beeyieldSupabase) throw new Error("Supabase not initialized", { cause: error });
            const { data } = await beeyieldSupabase.from('farmers').select('*');
            return stripTestAdminRecords(data || []);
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
            if (!beeyieldSupabase) throw apiError;
            const { error } = await beeyieldSupabase.from('farmers').delete().eq('id', id);
            if (error) throw error;
            return { success: true };
        }
    },

    // ============== STOCK MOVEMENTS ==============
    getStockMovements: async () => {
        try { return stripTestAdminRecords(await apiGet<any[]>('/admin/stock-movements')); }
        catch { return stripTestAdminRecords((await supabase?.from('stock_movements').select('*'))?.data || []); }
    },

    createStockMovement: async (data: any) => {
        return await apiPost<any>('/admin/stock-movements', data);
    },

    // ============== APIARIES & HIVES ==============
    getApiaries: async () => {
        try { return stripTestAdminRecords(await apiGet<any[]>('/admin/apiaries')); }
        catch {
            const client = beeyieldSupabase || supabase;
            if (!client) return [];
            const { data, error } = await client
                .from('apiaries')
                .select('*, farmer:farmers(name)')
                .order('created_at', { ascending: false });
            if (!error && Array.isArray(data)) return stripTestAdminRecords(data);
            const fallback = await client.from('apiaries').select('*').order('created_at', { ascending: false });
            return stripTestAdminRecords(fallback.data || []);
        }
    },

    getHives: async () => {
        try { return stripTestAdminRecords(await apiGet<any[]>('/admin/hives')); }
        catch {
            const client = beeyieldSupabase || supabase;
            if (!client) return [];
            const { data, error } = await client
                .from('hives')
                .select('*, apiary:apiaries(name), farmer:farmers(name)')
                .order('created_at', { ascending: false });
            if (!error && Array.isArray(data)) return stripTestAdminRecords(data);
            const fallback = await client.from('hives').select('*').order('created_at', { ascending: false });
            return stripTestAdminRecords(fallback.data || []);
        }
    },

    createApiary: async (data: any) => {
        try { return await apiPost<any>('/admin/apiaries', data); }
        catch {
            if (!supabase) throw new Error("Supabase not initialized");
            const { data: res, error } = await supabase.from('apiaries').insert(data).select().single();
            if (error) throw error;
            return res;
        }
    },

    updateApiary: async (id: string, data: any) => {
        try { return await apiPut<any>(`/admin/apiaries/${id}`, data); }
        catch {
            if (!supabase) throw new Error("Supabase not initialized");
            const { data: res, error } = await supabase.from('apiaries').update(data).eq('id', id).select().single();
            if (error) throw error;
            return res;
        }
    },

    deleteApiary: async (id: string) => {
        try { return await apiDelete<any>(`/admin/apiaries/${id}`); }
        catch {
            if (!supabase) throw new Error("Supabase not initialized");
            const { error } = await supabase.from('apiaries').delete().eq('id', id);
            if (error) throw error;
            return { success: true };
        }
    },

    createHive: async (data: any) => {
        try { return await apiPost<any>('/admin/hives', data); }
        catch {
            if (!supabase) throw new Error("Supabase not initialized");
            const { data: res, error } = await supabase.from('hives').insert(data).select().single();
            if (error) throw error;
            return res;
        }
    },

    updateHive: async (id: string, data: any) => {
        try { return await apiPut<any>(`/admin/hives/${id}`, data); }
        catch {
            if (!supabase) throw new Error("Supabase not initialized");
            const { data: res, error } = await supabase.from('hives').update(data).eq('id', id).select().single();
            if (error) throw error;
            return res;
        }
    },

    deleteHive: async (id: string) => {
        try { return await apiDelete<any>(`/admin/hives/${id}`); }
        catch {
            if (!supabase) throw new Error("Supabase not initialized");
            const { error } = await supabase.from('hives').delete().eq('id', id);
            if (error) throw error;
            return { success: true };
        }
    },

    // ============== HARVESTS ==============
    getHarvests: async () => {
        try { return stripTestAdminRecords(await apiGet<any[]>('/admin/harvests')); }
        catch {
            const client = beeyieldSupabase || supabase;
            if (!client) return [];
            const { data, error } = await client
                .from('harvests')
                .select('*, hive:hives(hive_code), farmer:farmers(name)')
                .order('harvest_date', { ascending: false });
            if (!error && Array.isArray(data)) return stripTestAdminRecords(data);
            const fallback = await client.from('harvests').select('*');
            return stripTestAdminRecords(fallback.data || []);
        }
    },

    createHarvest: async (data: any) => {
        try { return await apiPost<any>('/admin/harvests', data); }
        catch {
            if (!supabase) throw new Error("Supabase not initialized");
            const { data: res, error } = await supabase.from('harvests').insert(data).select().single();
            if (error) throw error;
            return res;
        }
    },

    updateHarvest: async (id: string, data: any) => {
        try { return await apiPut<any>(`/admin/harvests/${id}`, data); }
        catch {
            if (!supabase) throw new Error("Supabase not initialized");
            const { data: res, error } = await supabase.from('harvests').update(data).eq('id', id).select().single();
            if (error) throw error;
            return res;
        }
    },

    deleteHarvest: async (id: string) => {
        try { return await apiDelete<any>(`/admin/harvests/${id}`); }
        catch {
            if (!supabase) throw new Error("Supabase not initialized");
            const { error } = await supabase.from('harvests').delete().eq('id', id);
            if (error) throw error;
            return { success: true };
        }
    },

    // ============== POLLINATION ==============
    getPollinationRequests: async () => {
        try { return stripTestAdminRecords(await apiGet<any[]>('/admin/pollination')); }
        catch { return stripTestAdminRecords((await supabase?.from('pollination_contracts').select('*'))?.data || []); }
    },

    updatePollinationRequestStatus: async (id: string, status: string) => {
        return await apiPut<any>(`/admin/pollination/${id}/status`, { status });
    },

    deletePollinationRequest: async (id: string) => {
        return await apiDelete<any>(`/admin/pollination/${id}`);
    },

    // ============== CONTACT ==============
    getContactRequests: async () => {
        try { return stripTestAdminRecords(await apiGet<any[]>('/admin/contact')); }
        catch { return stripTestAdminRecords((await supabase?.from('contact_submissions').select('*'))?.data || []); }
    },

    updateContactRequestStatus: async (id: string, status: string) => {
        return await apiPut<any>(`/admin/contact/${id}/status`, { status });
    },

    deleteContactRequest: async (id: string) => {
        return await apiDelete<any>(`/admin/contact/${id}`);
    },

    // ============== ACTIVITY LOGS ==============
    getActivityLogs: async (filters: any) => {
        const queryParams = new URLSearchParams(filters).toString();
        return stripTestAdminRecords(await apiGet<any[]>(`/admin/activity-logs?${queryParams}`));
    },

    getActivityStats: async (days: number) => {
        return await apiGet<any>(`/admin/activity-logs/stats?days=${days}`);
    },

    logActivity: async (activity: any) => {
        try { return await apiPost<any>('/admin/activity-logs', activity); }
        catch { return null; }
    },

    // ============== DASHBOARD STATS ==============
    getDashboardStats: async () => {
        try {
            return await apiGet<any>('/admin/stats');
        } catch (error) {
            console.error("Dashboard stats API failed, calculating from Supabase", error);
            if (!supabase) return null;

            try {
                const [
                    { count: totalOrders },
                    { count: pendingOrders },
                    { count: totalProducts },
                    { count: totalUsers },
                    { count: totalApiaries },
                    { count: totalHives },
                    { count: totalFarmers },
                    { count: totalHarvests },
                    { data: revenueData },
                    { data: weightData }
                ] = await Promise.all([
                    supabase.from('orders').select('*', { count: 'exact', head: true }),
                    supabase.from('orders').select('*', { count: 'exact', head: true }).eq('status', 'pending'),
                    supabase.from('products').select('*', { count: 'exact', head: true }),
                    supabase.from('profiles').select('*', { count: 'exact', head: true }),
                    supabase.from('apiaries').select('*', { count: 'exact', head: true }),
                    supabase.from('hives').select('*', { count: 'exact', head: true }),
                    supabase.from('farmers').select('*', { count: 'exact', head: true }),
                    supabase.from('harvests').select('*', { count: 'exact', head: true }),
                    supabase.from('orders').select('total_amount').neq('status', 'cancelled'),
                    supabase.from('harvests').select('quantity_kg')
                ]);

                const totalRevenue = revenueData?.reduce((sum, o) => sum + (o.total_amount || 0), 0) || 0;
                const totalHoneyKg = weightData?.reduce((sum, h) => sum + (Number(h.quantity_kg) || 0), 0) || 0;

                return {
                    total_orders: totalOrders || 0,
                    pending_orders: pendingOrders || 0,
                    total_products: totalProducts || 0,
                    total_users: totalUsers || 0,
                    total_apiaries: totalApiaries || 0,
                    total_hives: totalHives || 0,
                    total_farmers: totalFarmers || 0,
                    total_harvests: totalHarvests || 0,
                    total_revenue_kes: totalRevenue,
                    total_honey_kg: totalHoneyKg,
                    total_acres: 0, // Placeholder
                    category_counts: { honey: totalProducts || 0, learn: 0, sensors: 0 }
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
            console.warn("Failed to fetch admin users:", error);
            return [];
        }
    },

    createUser: async (userData: any) => {
        return await apiPost<any>('/admin/users', userData);
    },

    updateUserRole: async (userId: string, role: string) => {
        return await apiPut<any>(`/admin/users/${userId}/role`, { role });
    },

    deleteUser: async (userId: string) => {
        return await apiDelete<any>(`/admin/users/${userId}`);
    },

    updateUser: async (userId: string, userData: any) => {
        try {
            return await apiPut<any>(`/admin/users/${userId}`, userData);
        } catch (error) {
            console.error("Failed to update user via API", error);
            if (!supabase) throw new Error("Supabase not initialized", { cause: error });
            const { data, error: sbError } = await supabase.from('profiles').update(userData).eq('id', userId).select().single();
            if (sbError) throw sbError;
            return data;
        }
    },

    // ============== JOB MANAGEMENT ==============
    getJobs: async () => {
        if (!supabase) throw new Error("Supabase not initialized");
        const { data, error } = await supabase
            .from('jobs')
            .select('*')
            .order('created_at', { ascending: false });
        if (error) throw error;
        return data || [];
    },

    createJob: async (jobData: any) => {
        if (!supabase) throw new Error("Supabase not initialized");
        const { data, error } = await supabase
            .from('jobs')
            .insert(jobData)
            .select()
            .single();
        if (error) throw error;
        return data;
    },

    updateJob: async (id: string, jobData: any) => {
        if (!supabase) throw new Error("Supabase not initialized");
        const { data, error } = await supabase
            .from('jobs')
            .update(jobData)
            .eq('id', id)
            .select()
            .single();
        if (error) throw error;
        return data;
    },

    deleteJob: async (id: string) => {
        if (!supabase) throw new Error("Supabase not initialized");
        const { error } = await supabase
            .from('jobs')
            .delete()
            .eq('id', id);
        if (error) throw error;
        return { success: true };
    },

    getApplications: async () => {
        if (!supabase) throw new Error("Supabase not initialized");
        const { data, error } = await supabase
            .from('job_applications')
            .select('*, jobs(title)')
            .order('created_at', { ascending: false });
        if (error) throw error;
        return data || [];
    },

    updateApplicationStatus: async (id: string, status: string) => {
        if (!supabase) throw new Error("Supabase not initialized");
        const { data, error } = await supabase
            .from('job_applications')
            .update({ status })
            .eq('id', id)
            .select()
            .single();
        if (error) throw error;
        return data;
    },

    getResumeSignedUrl: async (resumePath: string) => {
        if (!supabase) throw new Error("Supabase not initialized");
        const { data, error } = await supabase.storage
            .from('resumes')
            .createSignedUrl(resumePath, 3600);
        if (error) throw error;
        return data.signedUrl;
    },

    // ============== EXTENDED DASHBOARD ==============
    getGeneratedDocuments: async (filters: any = {}) => {
        const queryParams = new URLSearchParams(filters).toString();
        return stripTestAdminRecords(await apiGet<any[]>(`/admin/documents?${queryParams}`));
    },

    getDocumentStats: async (days: number = 30) => {
        return await apiGet<any>(`/admin/documents/stats?days=${days}`);
    },

    getHistory: async (filters: any = {}) => {
        const queryParams = new URLSearchParams(filters).toString();
        return stripTestAdminRecords(await apiGet<any[]>(`/admin/history?${queryParams}`));
    },

    getHistoryStats: async (days: number = 30) => {
        return await apiGet<any>(`/admin/history/stats?days=${days}`);
    },

    getPaymentTransactions: async (filters: any = {}) => {
        const queryParams = new URLSearchParams(filters).toString();
        return stripTestAdminRecords(await apiGet<any[]>(`/admin/payments?${queryParams}`));
    },

    getPaymentStats: async (days: number = 30) => {
        return await apiGet<any>(`/admin/payments/stats?days=${days}`);
    },

    getAccountRegistry: async (filters: any = {}) => {
        const queryParams = new URLSearchParams(filters).toString();
        return stripTestAdminRecords(await apiGet<any[]>(`/admin/accounts?${queryParams}`));
    },

    getAccountStats: async (days: number = 30) => {
        return await apiGet<any>(`/admin/accounts/stats?days=${days}`);
    },

    getInvoiceRegistry: async (filters: any = {}) => {
        const queryParams = new URLSearchParams(filters).toString();
        return stripTestAdminRecords(await apiGet<any[]>(`/admin/invoices?${queryParams}`));
    },

    getInvoiceStats: async (days: number = 30) => {
        return await apiGet<any>(`/admin/invoices/stats?days=${days}`);
    },

    getExtendedDashboardStats: async (days: number = 7) => {
        return await apiGet<any>(`/admin/dashboard-extended?days=${days}`);
    },

    // ============== LOGGING METHODS ==============
    logDocument: async (doc: any) => {
        return await apiPost<any>('/admin/documents', doc);
    },

    logHistory: async (trace: any) => {
        return await apiPost<any>('/admin/history', trace);
    },

    logTrace: async (trace: any) => {
        return await apiPost<any>('/admin/history', trace);
    },

    logPayment: async (payment: any) => {
        return await apiPost<any>('/admin/payments', payment);
    }
};
