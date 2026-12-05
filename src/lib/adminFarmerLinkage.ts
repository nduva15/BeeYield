/**
 * Relational linkage utilities for the BeeYield Admin Console.
 * Unifies Farmers, Auth Accounts, Apiaries, Hives, Harvests, Traceability Batches,
 * and Shop Orders so every partner view shows complete cross-linked operational data.
 */

import { formatBeeYieldOccupation, normalizeBeeYieldOccupation } from '@/lib/beeyieldOnboarding';

export interface LinkedFarmerBundle {
    id: string;
    userId: string | null;
    farmerRecordId: string | null;
    farmerCode: string;
    name: string;
    email: string;
    phone: string;
    idNumber: string;
    occupation: string;
    occupationLabel: string;
    farmName: string;
    region: string;
    county: string;
    country: string;
    locationDisplay: string;
    acres: number;
    experienceYears: number;
    story: string;
    heardFrom: string;
    provider: string;
    role: string;
    verificationStatus: string;
    certificationStatus: string;
    onboardingCompleted: boolean;
    isActive: boolean;
    createdAt: string;
    lastSignInAt: string;
    avatarUrl?: string;
    rawFarmer: any;
    account: any | null;
    apiaries: any[];
    hives: any[];
    harvests: any[];
    batches: any[];
    orders: any[];
    totalHarvestKg: number;
    totalOrdersKes: number;
}

const normStr = (v: unknown): string => String(v || '').trim().toLowerCase();

export function safeFormatDate(raw?: string | null): string {
    if (!raw) return '—';
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return String(raw);
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function safeFormatDateTime(raw?: string | null): string {
    if (!raw) return '—';
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return String(raw);
    return d.toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
}

export function getFarmerIdsSet(farmer: any, account?: any): Set<string> {
    const ids = new Set<string>();
    for (const candidate of [
        farmer?.id,
        farmer?.user_id,
        farmer?.owner_user_id,
        farmer?.farmer_record_id,
        farmer?.farmer_id,
        account?.id,
        account?.user_id,
    ]) {
        const s = String(candidate || '').trim();
        if (s) ids.add(s);
    }
    return ids;
}

export function recordBelongsToFarmer(
    record: any,
    ids: Set<string>,
    emailLower: string,
    nameLower: string,
    apiaryIds?: Set<string>,
    hiveIds?: Set<string>,
): boolean {
    if (!record) return false;
    for (const key of ['owner_user_id', 'user_id', 'farmer_id', 'beekeeper_id']) {
        const val = String(record[key] || '').trim();
        if (val && ids.has(val)) return true;
    }
    if (record.farmer?.id && ids.has(String(record.farmer.id).trim())) return true;
    if (apiaryIds && record.apiary_id && apiaryIds.has(String(record.apiary_id).trim())) return true;
    if (hiveIds && record.hive_id && hiveIds.has(String(record.hive_id).trim())) return true;

    if (emailLower) {
        for (const em of [
            record.farmer_email,
            record.email,
            record.customer_email,
            record.farmer?.email,
            record.shipping_address?.email,
        ]) {
            if (normStr(em) === emailLower) return true;
        }
    }

    if (nameLower && nameLower !== 'beekeeper' && nameLower !== 'farmer' && nameLower !== 'unassigned beekeeper') {
        for (const nm of [
            record.farmer_name,
            record.beekeeper_name,
            record.harvester_name,
            record.farmer?.name,
        ]) {
            if (normStr(nm) === nameLower) return true;
        }
    }

    return false;
}

export function buildLinkedFarmerDirectory(params: {
    farmers: any[];
    users: any[];
    apiaries: any[];
    hives: any[];
    harvests: any[];
    batches: any[];
    orders?: any[];
}): LinkedFarmerBundle[] {
    const { farmers = [], users = [], apiaries = [], hives = [], harvests = [], batches = [], orders = [] } = params;

    // Index accounts by id and email
    const accountById = new Map<string, any>();
    const accountByEmail = new Map<string, any>();
    for (const u of users) {
        if (!u) continue;
        if (u.id) accountById.set(String(u.id), u);
        if (u.user_id) accountById.set(String(u.user_id), u);
        const em = normStr(u.email);
        if (em) accountByEmail.set(em, u);
    }

    // Deduplicate combined farmer + user list
    const mergedSources: any[] = [];
    const seenKeys = new Set<string>();

    const addSource = (row: any) => {
        if (!row) return;
        const uid = String(row.user_id || row.id || '').trim();
        const em = normStr(row.email);
        const dedupeKey = em ? `email:${em}` : uid ? `id:${uid}` : '';
        if (dedupeKey && seenKeys.has(dedupeKey)) return;
        if (dedupeKey) seenKeys.add(dedupeKey);
        mergedSources.push(row);
    };

    farmers.forEach(addSource);
    users.forEach(addSource);

    return mergedSources.map((src) => {
        const em = normStr(src.email);
        const account =
            accountById.get(String(src.user_id || src.id || '')) ||
            (em ? accountByEmail.get(em) : null) ||
            null;

        const ids = getFarmerIdsSet(src, account);
        const displayName =
            src.full_name ||
            src.name ||
            account?.full_name ||
            [src.first_name || account?.first_name, src.last_name || account?.last_name].filter(Boolean).join(' ') ||
            (em ? em.split('@')[0] : 'Partner');
        const nameLower = normStr(displayName);

        const linkedApiaries = apiaries.filter((a) => recordBelongsToFarmer(a, ids, em, nameLower));
        const apiaryIdSet = new Set(linkedApiaries.map((a) => String(a.id || '')).filter(Boolean));

        const linkedHives = hives.filter((h) => recordBelongsToFarmer(h, ids, em, nameLower, apiaryIdSet));
        const hiveIdSet = new Set(linkedHives.map((h) => String(h.id || '')).filter(Boolean));

        const linkedHarvests = harvests.filter((hr) =>
            recordBelongsToFarmer(hr, ids, em, nameLower, apiaryIdSet, hiveIdSet),
        );
        const linkedBatches = batches.filter((b) =>
            recordBelongsToFarmer(b, ids, em, nameLower, apiaryIdSet, hiveIdSet),
        );
        const linkedOrders = orders.filter((o) => recordBelongsToFarmer(o, ids, em, ''));

        const totalHarvestKg =
            linkedHarvests.length > 0
                ? Number(
                      linkedHarvests
                          .reduce((sum, hr) => sum + (Number(hr.quantity_kg ?? hr.weight_kg ?? 0) || 0), 0)
                          .toFixed(1),
                  )
                : Number(Number(src.total_harvest_kg || 0).toFixed(1));

        const totalOrdersKes = linkedOrders.reduce((sum, o) => {
            const st = normStr(o.status);
            if (st === 'cancelled' || st === 'canceled' || st === 'refunded') return sum;
            return sum + (Number(o.total_amount ?? o.total_kes ?? 0) || 0);
        }, 0);

        const apiaryAcres = linkedApiaries.reduce(
            (sum, a) => sum + (Number(a.acres ?? a.size_acres ?? a.acreage ?? 0) || 0),
            0,
        );
        const totalAcres = Number(Math.max(Number(src.acres ?? account?.acres ?? 0) || 0, apiaryAcres).toFixed(2));

        const rawOcc = src.occupation || src.user_role_type || account?.occupation || account?.user_role_type || '';
        const occNorm = normalizeBeeYieldOccupation(rawOcc) || '';
        const occLabel = formatBeeYieldOccupation(rawOcc) || 'Unspecified';

        const locParts = [
            ...(Array.isArray(src.locations) ? src.locations : []),
            src.location_name,
            src.county,
            src.region || account?.region,
            src.country || account?.country,
        ]
            .map((x) => String(x || '').trim())
            .filter(Boolean);
        const uniqueLocs = Array.from(new Set(locParts));

        return {
            id: String(src.id || account?.id || em || displayName),
            userId: String(src.user_id || account?.id || '') || null,
            farmerRecordId: String(src.farmer_record_id || (src.farmer_id ? src.id : '') || '') || null,
            farmerCode: String(src.farmer_code || src.farmer_id || '').trim(),
            name: displayName,
            email: src.email || account?.email || '',
            phone: src.phone || account?.phone || '',
            idNumber: src.id_number || account?.id_number || '',
            occupation: occNorm,
            occupationLabel: occLabel,
            farmName: src.farm_name || account?.farm_name || '',
            region: src.region || account?.region || '',
            county: src.county || account?.county || '',
            country: src.country || account?.country || '',
            locationDisplay: uniqueLocs.slice(0, 2).join(' · ') || '—',
            acres: totalAcres,
            experienceYears: Number(src.experience_years || 0),
            story: src.story || src.bio || account?.bio || '',
            heardFrom: src.heard_from || account?.heard_from || '',
            provider: src.provider || account?.provider || 'email',
            role: src.role || account?.role || 'beekeeper',
            verificationStatus: src.verification_status || account?.verification_status || 'pending',
            certificationStatus: src.certification_status || 'Pending',
            onboardingCompleted: Boolean(src.onboarding_completed ?? account?.onboarding_completed),
            isActive: src.is_active !== false && src.status !== 'inactive',
            createdAt: src.created_at || account?.created_at || '',
            lastSignInAt: src.last_sign_in_at || account?.last_sign_in_at || '',
            avatarUrl: src.avatar_url || account?.avatar_url,
            rawFarmer: src,
            account,
            apiaries: linkedApiaries,
            hives: linkedHives,
            harvests: linkedHarvests,
            batches: linkedBatches,
            orders: linkedOrders,
            totalHarvestKg,
            totalOrdersKes,
        };
    });
}

export function findLinkedFarmerForEntity(
    entity: any,
    directory: LinkedFarmerBundle[],
): LinkedFarmerBundle | null {
    if (!entity || directory.length === 0) return null;
    const candidateIds = [
        entity.owner_user_id,
        entity.user_id,
        entity.farmer_id,
        entity.beekeeper_id,
        entity.farmer?.id,
        entity.id,
    ]
        .map((x) => String(x || '').trim())
        .filter(Boolean);

    const candidateEmail = normStr(
        entity.farmer_email || entity.email || entity.farmer?.email || entity.customer_email,
    );
    const candidateName = normStr(
        entity.farmer_name || entity.beekeeper_name || entity.harvester_name || entity.farmer?.name || entity.full_name || entity.name,
    );

    for (const bundle of directory) {
        const ids = getFarmerIdsSet(bundle.rawFarmer, bundle.account);
        if (candidateIds.some((cid) => ids.has(cid))) return bundle;
        if (candidateEmail && normStr(bundle.email) === candidateEmail) return bundle;
    }

    if (candidateName && candidateName !== 'unassigned beekeeper' && candidateName !== 'assigned partner') {
        const byName = directory.find((b) => normStr(b.name) === candidateName);
        if (byName) return byName;
    }

    return null;
}

export function buildFallbackFarmerBundle(
    entity: any,
    datasets?: {
        apiaries?: any[];
        hives?: any[];
        harvests?: any[];
        batches?: any[];
        orders?: any[];
    },
): LinkedFarmerBundle {
    const id = String(
        entity?.user_id ||
        entity?.farmer_id ||
        entity?.id ||
        entity?.batch_code ||
        `record-${Date.now()}`,
    );
    const email = String(
        entity?.email || entity?.farmer_email || entity?.farmer?.email || entity?.customer_email || '',
    ).trim();
    const name =
        String(
            entity?.full_name ||
            [entity?.first_name, entity?.last_name].filter(Boolean).join(' ') ||
            entity?.farmer_name ||
            entity?.beekeeper_name ||
            entity?.harvester_name ||
            entity?.farmer?.name ||
            entity?.name ||
            email.split('@')[0] ||
            'BeeYield Partner',
        ).trim();
    const normEmail = normStr(email);
    const normName = normStr(name);

    const matchesRecord = (rec: any): boolean => {
        if (!rec) return false;
        const recIds = [rec.user_id, rec.farmer_id, rec.owner_id, rec.beekeeper_id]
            .map((v) => String(v || '').trim())
            .filter(Boolean);
        if (recIds.includes(id)) return true;
        const recEmail = normStr(rec.email || rec.farmer_email || rec.farmer?.email || rec.customer_email);
        if (normEmail && recEmail && recEmail === normEmail) return true;
        const recName = normStr(rec.farmer_name || rec.beekeeper_name || rec.harvester_name || rec.farmer?.name);
        if (normName && recName && recName === normName) return true;
        return false;
    };

    const matchedApiaries = (datasets?.apiaries || []).filter(matchesRecord);
    const matchedHives = (datasets?.hives || []).filter(matchesRecord);
    const matchedHarvests = (datasets?.harvests || []).filter(matchesRecord);
    const matchedBatches = (datasets?.batches || []).filter(matchesRecord);
    const matchedOrders = (datasets?.orders || []).filter(matchesRecord);

    const rawOcc = entity?.occupation || entity?.user_role_type || entity?.account_type || 'beekeeper';
    const normOcc = normalizeBeeYieldOccupation(rawOcc) || 'beekeeper';
    const totalHarvestKg = matchedHarvests.reduce(
        (sum, h) => sum + (Number(h?.quantity_kg ?? h?.weight_kg ?? 0) || 0),
        0,
    );
    const totalOrdersKes = matchedOrders.reduce(
        (sum, o) => sum + (Number(o?.total_amount ?? o?.total_kes ?? o?.total ?? 0) || 0),
        0,
    );

    return {
        id,
        userId: entity?.user_id || entity?.id || null,
        farmerRecordId: entity?.farmer_id || entity?.id || null,
        farmerCode: String(entity?.farmer_code || `BY-${id.slice(0, 6).toUpperCase()}`),
        name,
        email,
        phone: String(entity?.phone || entity?.farmer_phone || ''),
        idNumber: String(entity?.id_number || ''),
        occupation: normOcc,
        occupationLabel: formatBeeYieldOccupation(rawOcc) || 'Partner',
        farmName: String(entity?.farm_name || entity?.apiary_name || ''),
        region: String(entity?.region || entity?.location_region || ''),
        county: String(entity?.county || entity?.location_county || ''),
        country: String(entity?.country || 'Kenya'),
        locationDisplay: String(
            entity?.location_display ||
            entity?.region ||
            entity?.location_county ||
            entity?.location_name ||
            entity?.country ||
            '—',
        ),
        acres: Number(entity?.acres || 0),
        experienceYears: Number(entity?.experience_years || 0),
        story: String(entity?.bio || entity?.story || ''),
        heardFrom: String(entity?.heard_from || ''),
        provider: String(entity?.provider || 'email'),
        role: String(entity?.role || 'user'),
        verificationStatus: String(entity?.verification_status || 'pending'),
        certificationStatus: String(entity?.certification_status || 'Pending'),
        onboardingCompleted: Boolean(entity?.onboarding_completed),
        isActive: entity?.is_active !== false,
        createdAt: String(entity?.created_at || ''),
        lastSignInAt: String(entity?.last_sign_in_at || ''),
        avatarUrl: entity?.avatar_url || undefined,
        rawFarmer: entity,
        account: entity,
        apiaries: matchedApiaries,
        hives: matchedHives,
        harvests: matchedHarvests,
        batches: matchedBatches,
        orders: matchedOrders,
        totalHarvestKg,
        totalOrdersKes,
    };
}
