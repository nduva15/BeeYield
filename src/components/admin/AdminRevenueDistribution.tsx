import React, { useMemo, useState } from 'react';
import {
    AreaChart,
    Area,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    ResponsiveContainer,
    PieChart,
    Pie,
    Cell,
} from 'recharts';
import {
    TrendingUp,
    Wallet,
    ShoppingBag,
    Package,
    CreditCard,
    AlertTriangle,
    ArrowUpRight,
    Bug,
    MessageSquare,
    Mail,
    MapPin,
    Leaf,
    Database,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { glass } from '@/components/beeyield/GlassTheme';

interface AdminRevenueDistributionProps {
    orders: any[];
    products: any[];
    payments: any[];
    pollinationRequests: any[];
    contacts: any[];
    subscribers: any[];
    apiaries: any[];
    hives: any[];
    harvests: any[];
    batches: any[];
    onTabChange: (tab: string) => void;
}

const CATEGORY_COLORS = ['#1B9157', '#f59e0b', '#0d9488', '#d97706', '#64748b'];

const PAID_STATUSES = new Set(['completed', 'paid', 'delivered', 'fulfilled', 'succeeded', 'success']);
const PROCESSING_STATUSES = new Set(['processing', 'shipped', 'confirmed', 'in_transit']);
const CANCELLED_STATUSES = new Set(['cancelled', 'canceled', 'refunded', 'failed']);

function formatKES(amount: number): string {
    return `KES ${Math.round(amount || 0).toLocaleString()}`;
}

function getOrderAmount(order: any): number {
    return Number(order?.total_amount ?? order?.total_kes ?? order?.total ?? order?.amount ?? 0) || 0;
}

function normalizeStatus(raw?: string): 'completed' | 'processing' | 'pending' | 'cancelled' {
    const s = String(raw || 'pending').toLowerCase().trim();
    if (PAID_STATUSES.has(s)) return 'completed';
    if (PROCESSING_STATUSES.has(s)) return 'processing';
    if (CANCELLED_STATUSES.has(s)) return 'cancelled';
    return 'pending';
}

function normalizeChannel(raw?: string): string {
    const s = String(raw || '').toLowerCase();
    if (s.includes('mpesa') || s.includes('m-pesa') || s.includes('safaricom')) return 'M-Pesa';
    if (s.includes('stripe') || s.includes('card') || s.includes('visa') || s.includes('mastercard')) return 'Card / Stripe';
    if (s.includes('bank') || s.includes('eft') || s.includes('wire')) return 'Bank Transfer';
    if (s.includes('cash') || s.includes('cod')) return 'Cash on Delivery';
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : 'Direct / Unspecified';
}

function normalizeCategory(raw?: string): string {
    const s = String(raw || '').toLowerCase();
    if (s.includes('sensor') || s.includes('iot') || s.includes('device') || s.includes('hardware') || s.includes('scale')) {
        return 'IoT & Sensors';
    }
    if (s.includes('learn') || s.includes('course') || s.includes('book') || s.includes('training') || s.includes('manual')) {
        return 'Learning & Guides';
    }
    if (s.includes('pollination') || s.includes('service') || s.includes('hive')) {
        return 'Pollination & Equipment';
    }
    if (s.includes('honey') || s.includes('wax') || s.includes('propolis') || s.includes('pollen')) {
        return 'Raw Honey & Hive Products';
    }
    return 'Shop Merchandise';
}

export const AdminRevenueDistribution: React.FC<AdminRevenueDistributionProps> = ({
    orders,
    products,
    payments,
    pollinationRequests,
    contacts,
    subscribers,
    apiaries,
    hives,
    harvests,
    batches,
    onTabChange,
}) => {
    const [range, setRange] = useState<'6m' | '12m' | 'all'>('6m');

    const analytics = useMemo(() => {
        const productById = new Map<string, any>();
        const productByName = new Map<string, any>();
        products.forEach((p) => {
            if (p?.id) productById.set(String(p.id), p);
            if (p?.name) productByName.set(String(p.name).toLowerCase(), p);
        });

        let realizedRevenue = 0;
        let pendingRevenue = 0;
        let processingRevenue = 0;
        let cancelledRevenue = 0;

        const statusTotals: Record<'completed' | 'processing' | 'pending' | 'cancelled', { amount: number; count: number }> = {
            completed: { amount: 0, count: 0 },
            processing: { amount: 0, count: 0 },
            pending: { amount: 0, count: 0 },
            cancelled: { amount: 0, count: 0 },
        };

        const channelMap = new Map<string, { amount: number; count: number }>();
        const categoryMap = new Map<string, { amount: number; units: number }>();
        const productSalesMap = new Map<string, { name: string; category: string; revenue: number; units: number; stock: number | null }>();
        const monthlyMap = new Map<string, { key: string; label: string; realized: number; pending: number; orders: number }>();

        // Seed last 6 or 12 months so the chart always has a continuous axis
        const seedMonths = range === '12m' ? 12 : 6;
        const now = new Date();
        if (range !== 'all') {
            for (let i = seedMonths - 1; i >= 0; i--) {
                const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
                const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
                const label = d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
                monthlyMap.set(key, { key, label, realized: 0, pending: 0, orders: 0 });
            }
        }

        orders.forEach((order) => {
            const amount = getOrderAmount(order);
            const status = normalizeStatus(order?.status || order?.payment_status);
            statusTotals[status].amount += amount;
            statusTotals[status].count += 1;

            if (status === 'completed') realizedRevenue += amount;
            else if (status === 'processing') processingRevenue += amount;
            else if (status === 'pending') pendingRevenue += amount;
            else cancelledRevenue += amount;

            // Channel
            if (status !== 'cancelled') {
                const ch = normalizeChannel(order?.payment_method || order?.payment_provider || order?.channel);
                const prev = channelMap.get(ch) || { amount: 0, count: 0 };
                prev.amount += amount;
                prev.count += 1;
                channelMap.set(ch, prev);
            }

            // Monthly trend
            const rawDate = order?.created_at || order?.order_date || order?.updated_at;
            if (rawDate) {
                const d = new Date(rawDate);
                if (!Number.isNaN(d.getTime())) {
                    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
                    const label = d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
                    if (range === 'all' || monthlyMap.has(key)) {
                        const bucket = monthlyMap.get(key) || { key, label, realized: 0, pending: 0, orders: 0 };
                        if (status === 'completed') bucket.realized += amount;
                        else if (status === 'pending' || status === 'processing') bucket.pending += amount;
                        bucket.orders += 1;
                        monthlyMap.set(key, bucket);
                    }
                }
            }

            // Category & Product breakdown from order items
            if (status !== 'cancelled') {
                const items = Array.isArray(order?.items)
                    ? order.items
                    : Array.isArray(order?.order_items)
                        ? order.order_items
                        : [];

                if (items.length > 0) {
                    items.forEach((item: any) => {
                        const qty = Number(item?.quantity ?? 1) || 1;
                        const unitPrice = Number(item?.price_kes ?? item?.unit_price ?? item?.price ?? 0) || 0;
                        const lineTotal = Number(item?.total ?? item?.subtotal ?? unitPrice * qty) || 0;
                        const matchedProduct =
                            (item?.product_id && productById.get(String(item.product_id))) ||
                            (item?.name && productByName.get(String(item.name).toLowerCase()));
                        const cat = normalizeCategory(item?.category || matchedProduct?.category || item?.name);
                        const prevCat = categoryMap.get(cat) || { amount: 0, units: 0 };
                        prevCat.amount += lineTotal;
                        prevCat.units += qty;
                        categoryMap.set(cat, prevCat);

                        const pName = item?.name || matchedProduct?.name || 'Shop Item';
                        const pKey = String(item?.product_id || pName).toLowerCase();
                        const prevProd = productSalesMap.get(pKey) || {
                            name: pName,
                            category: cat,
                            revenue: 0,
                            units: 0,
                            stock: matchedProduct?.stock_quantity ?? null,
                        };
                        prevProd.revenue += lineTotal;
                        prevProd.units += qty;
                        productSalesMap.set(pKey, prevProd);
                    });
                } else if (amount > 0) {
                    const cat = normalizeCategory(order?.category || order?.product_category || 'honey');
                    const prevCat = categoryMap.get(cat) || { amount: 0, units: 0 };
                    prevCat.amount += amount;
                    prevCat.units += 1;
                    categoryMap.set(cat, prevCat);
                }
            }
        });

        // Merge standalone payment transactions if payments table has channels/amounts not already in orders
        if (payments.length > 0 && channelMap.size === 0) {
            payments.forEach((tx) => {
                const amt = Number(tx?.amount ?? 0) || 0;
                const status = normalizeStatus(tx?.status);
                if (status === 'cancelled') return;
                const ch = normalizeChannel(tx?.provider || tx?.payment_method || tx?.method);
                const prev = channelMap.get(ch) || { amount: 0, count: 0 };
                prev.amount += amt;
                prev.count += 1;
                channelMap.set(ch, prev);
                if (orders.length === 0) {
                    if (status === 'completed') realizedRevenue += amt;
                    else pendingRevenue += amt;
                }
            });
        }

        // If no order items yet, show Shop catalog value distribution by category so the panel is always informative
        const isCatalogFallback = categoryMap.size === 0 && products.length > 0;
        if (isCatalogFallback) {
            products.forEach((p) => {
                const cat = normalizeCategory(p?.category || p?.name);
                const stock = Number(p?.stock_quantity ?? 0) || 0;
                const price = Number(p?.price_kes ?? p?.price ?? 0) || 0;
                const val = price * Math.max(stock, 1);
                const prev = categoryMap.get(cat) || { amount: 0, units: 0 };
                prev.amount += val;
                prev.units += stock;
                categoryMap.set(cat, prev);
            });
        }

        const grossActiveRevenue = realizedRevenue + processingRevenue + pendingRevenue;
        const activeOrderCount =
            statusTotals.completed.count + statusTotals.processing.count + statusTotals.pending.count;
        const avgOrderValue = activeOrderCount > 0 ? grossActiveRevenue / activeOrderCount : 0;
        const fulfillmentRate =
            orders.length > 0 ? Math.round((statusTotals.completed.count / orders.length) * 100) : 0;

        const catalogValue = products.reduce(
            (sum, p) => sum + (Number(p?.price_kes ?? p?.price ?? 0) || 0) * (Number(p?.stock_quantity ?? 0) || 0),
            0,
        );
        const lowStockProducts = products.filter((p) => Number(p?.stock_quantity ?? 0) <= 10);

        const categoryData = Array.from(categoryMap.entries())
            .map(([name, v], idx) => ({
                name,
                amount: Math.round(v.amount),
                units: v.units,
                color: CATEGORY_COLORS[idx % CATEGORY_COLORS.length],
            }))
            .sort((a, b) => b.amount - a.amount);

        const categoryTotal = categoryData.reduce((s, c) => s + c.amount, 0) || 1;

        const channelData = Array.from(channelMap.entries())
            .map(([name, v]) => ({ name, amount: Math.round(v.amount), count: v.count }))
            .sort((a, b) => b.amount - a.amount);
        const channelTotal = channelData.reduce((s, c) => s + c.amount, 0) || 1;

        const topProducts =
            productSalesMap.size > 0
                ? Array.from(productSalesMap.values())
                    .sort((a, b) => b.revenue - a.revenue)
                    .slice(0, 5)
                : products
                    .map((p) => ({
                        name: p.name || 'Unnamed Product',
                        category: normalizeCategory(p.category),
                        revenue: (Number(p.price_kes ?? p.price ?? 0) || 0) * (Number(p.stock_quantity ?? 0) || 0),
                        units: Number(p.stock_quantity ?? 0) || 0,
                        stock: Number(p.stock_quantity ?? 0),
                    }))
                    .sort((a, b) => b.revenue - a.revenue)
                    .slice(0, 5);

        const trendData = Array.from(monthlyMap.values()).sort((a, b) => a.key.localeCompare(b.key));
        const totalPollinationAcres = pollinationRequests.reduce(
            (sum, req) => sum + (Number(req?.acres ?? req?.farm_size_acres ?? 0) || 0),
            0,
        );
        const totalHarvestKg = harvests.reduce((sum, h) => sum + (Number(h?.quantity_kg ?? 0) || 0), 0);

        return {
            realizedRevenue,
            processingRevenue,
            pendingRevenue,
            cancelledRevenue,
            grossActiveRevenue,
            avgOrderValue,
            fulfillmentRate,
            catalogValue,
            lowStockProducts,
            statusTotals,
            categoryData,
            categoryTotal,
            isCatalogFallback,
            channelData,
            channelTotal,
            topProducts,
            hasSalesBreakdown: productSalesMap.size > 0,
            trendData,
            totalPollinationAcres,
            totalHarvestKg,
        };
    }, [orders, products, payments, pollinationRequests, harvests, range]);

    const statusRows = [
        { key: 'completed' as const, label: 'Paid / Completed', bar: 'bg-[#1B9157]', dot: 'bg-[#1B9157]', text: 'text-[#1B9157] dark:text-emerald-400' },
        { key: 'processing' as const, label: 'Processing / Shipped', bar: 'bg-teal-500', dot: 'bg-teal-500', text: 'text-teal-600 dark:text-teal-400' },
        { key: 'pending' as const, label: 'Pending Payment', bar: 'bg-amber-500', dot: 'bg-amber-500', text: 'text-amber-600 dark:text-amber-400' },
        { key: 'cancelled' as const, label: 'Cancelled / Refunded', bar: 'bg-destructive', dot: 'bg-destructive', text: 'text-destructive' },
    ];
    const totalAllStatuses =
        analytics.statusTotals.completed.amount +
        analytics.statusTotals.processing.amount +
        analytics.statusTotals.pending.amount +
        analytics.statusTotals.cancelled.amount || 1;

    return (
        <div className="space-y-5">
            {/* Revenue & Commerce Executive Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                <div className={cn(glass.statCard, 'p-4 border-t-2 border-t-[#1B9157]')}>
                    <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Realized Revenue</span>
                        <div className="p-2 rounded-lg bg-[#1B9157]/12 text-[#1B9157] dark:text-emerald-400">
                            <Wallet className="w-4 h-4" />
                        </div>
                    </div>
                    <p className="text-2xl font-extrabold font-mono tabular-nums text-foreground mt-2">{formatKES(analytics.realizedRevenue)}</p>
                    <div className="mt-2 h-1.5 w-full rounded-full bg-muted overflow-hidden">
                        <div
                            className="h-full rounded-full bg-[#1B9157] transition-all duration-500"
                            style={{ width: `${Math.min(100, Math.max(0, analytics.fulfillmentRate))}%` }}
                        />
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-1.5">
                        {analytics.statusTotals.completed.count} completed · <span className="font-mono font-semibold text-[#1B9157]">{analytics.fulfillmentRate}%</span> fulfilled
                    </p>
                </div>

                <div className={cn(glass.statCard, 'p-4 border-t-2 border-t-amber-500')}>
                    <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Pending &amp; Processing</span>
                        <div className="p-2 rounded-lg bg-amber-500/12 text-amber-600 dark:text-amber-400">
                            <TrendingUp className="w-4 h-4" />
                        </div>
                    </div>
                    <p className="text-2xl font-extrabold font-mono tabular-nums text-foreground mt-2">
                        {formatKES(analytics.pendingRevenue + analytics.processingRevenue)}
                    </p>
                    <p className="text-[11px] text-muted-foreground mt-2">
                        <span className="font-mono font-semibold text-foreground">{analytics.statusTotals.pending.count + analytics.statusTotals.processing.count}</span> active orders in pipeline
                    </p>
                </div>

                <div className={cn(glass.statCard, 'p-4 border-t-2 border-t-teal-600')}>
                    <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Avg. Order Value</span>
                        <div className="p-2 rounded-lg bg-teal-500/12 text-teal-600 dark:text-teal-400">
                            <CreditCard className="w-4 h-4" />
                        </div>
                    </div>
                    <p className="text-2xl font-extrabold font-mono tabular-nums text-foreground mt-2">{formatKES(analytics.avgOrderValue)}</p>
                    <p className="text-[11px] text-muted-foreground mt-2">
                        Across <span className="font-mono font-semibold text-foreground">{orders.length}</span> total shop orders
                    </p>
                </div>

                <div className={cn(glass.statCard, 'p-4 border-t-2 border-t-amber-700/70')}>
                    <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Shop Inventory Value</span>
                        <div className="p-2 rounded-lg bg-amber-600/12 text-amber-700 dark:text-amber-300">
                            <ShoppingBag className="w-4 h-4" />
                        </div>
                    </div>
                    <p className="text-2xl font-extrabold font-mono tabular-nums text-foreground mt-2">{formatKES(analytics.catalogValue)}</p>
                    <p className="text-[11px] text-muted-foreground mt-2 flex items-center gap-1.5">
                        <span className="font-mono font-semibold text-foreground">{products.length}</span> SKUs
                        {analytics.lowStockProducts.length > 0 && (
                            <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-semibold">
                                · <AlertTriangle className="w-3 h-3" /> {analytics.lowStockProducts.length} low stock
                            </span>
                        )}
                    </p>
                </div>
            </div>

            {/* Revenue Trend + Category Distribution */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* Area Chart: Monthly Revenue Trend */}
                <div className={cn(glass.section, 'lg:col-span-7 p-5')}>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                        <div>
                            <h3 className={glass.sectionTitle}>Revenue Trajectory (Shop &amp; Payments)</h3>
                            <p className="text-xs text-muted-foreground">
                                Realized vs. pending revenue across monthly order cycles.
                            </p>
                        </div>
                        <div className="flex items-center gap-3 self-start">
                            <div className="hidden sm:flex items-center gap-3 text-[11px] text-muted-foreground">
                                <span className="inline-flex items-center gap-1.5">
                                    <span className="w-2 h-2 rounded-full bg-[#1B9157]" />
                                    Realized
                                </span>
                                <span className="inline-flex items-center gap-1.5">
                                    <span className="w-2 h-2 rounded-full bg-amber-500" />
                                    Pending
                                </span>
                            </div>
                            <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5">
                                {(['6m', '12m', 'all'] as const).map((opt) => (
                                    <button
                                        key={opt}
                                        type="button"
                                        onClick={() => setRange(opt)}
                                        className={cn(
                                            'px-2.5 py-1 rounded-md text-[11px] font-semibold uppercase transition-colors',
                                            range === opt
                                                ? 'bg-[#1B9157] text-white shadow-xs'
                                                : 'text-muted-foreground hover:text-foreground',
                                        )}
                                    >
                                        {opt}
                                    </button>
                                ))}
                            </div>
                        </div>
                    </div>

                    <div className="h-[240px] w-full">
                        <ResponsiveContainer width="100%" height="100%">
                            <AreaChart data={analytics.trendData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                                <defs>
                                    <linearGradient id="adminRevRealized" x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="5%" stopColor="#1B9157" stopOpacity={0.35} />
                                        <stop offset="95%" stopColor="#1B9157" stopOpacity={0} />
                                    </linearGradient>
                                    <linearGradient id="adminRevPending" x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.3} />
                                        <stop offset="95%" stopColor="#f59e0b" stopOpacity={0} />
                                    </linearGradient>
                                </defs>
                                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.5} />
                                <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} axisLine={false} tickLine={false} />
                                <YAxis tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} axisLine={false} tickLine={false} width={54} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                                <Tooltip
                                    contentStyle={{
                                        backgroundColor: 'hsl(var(--card))',
                                        borderColor: 'hsl(var(--border))',
                                        borderRadius: '0.75rem',
                                        fontSize: '12px',
                                        color: 'hsl(var(--foreground))',
                                    }}
                                    formatter={(val: any, name: string) => [
                                        formatKES(Number(val) || 0),
                                        name === 'realized' ? 'Realized Revenue' : 'Pending / Processing',
                                    ]}
                                />
                                <Area type="monotone" dataKey="realized" stroke="#1B9157" strokeWidth={2.25} fill="url(#adminRevRealized)" />
                                <Area type="monotone" dataKey="pending" stroke="#f59e0b" strokeWidth={2} fill="url(#adminRevPending)" />
                            </AreaChart>
                        </ResponsiveContainer>
                    </div>
                </div>

                {/* Donut + Legend: Revenue by Category */}
                <div className={cn(glass.section, 'lg:col-span-5 p-5 flex flex-col')}>
                    <div className="flex items-start justify-between gap-2 mb-3">
                        <div>
                            <h3 className={glass.sectionTitle}>Revenue by Category</h3>
                            <p className="text-xs text-muted-foreground">
                                {analytics.isCatalogFallback
                                    ? 'Catalog value share by category (updates automatically as orders arrive).'
                                    : 'Live revenue share across Shop product lines.'}
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={() => onTabChange('products')}
                            className="text-xs font-semibold text-[#f59e0b] hover:underline inline-flex items-center gap-0.5 shrink-0"
                        >
                            Shop <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                    </div>

                    {analytics.categoryData.length === 0 ? (
                        <div className="flex-1 flex items-center justify-center text-xs text-muted-foreground py-12">
                            No product or order category data yet.
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center flex-1">
                            <div className="h-[190px] w-full relative">
                                <ResponsiveContainer width="100%" height="100%">
                                    <PieChart>
                                        <Pie
                                            data={analytics.categoryData}
                                            dataKey="amount"
                                            nameKey="name"
                                            innerRadius={54}
                                            outerRadius={78}
                                            paddingAngle={3}
                                            strokeWidth={0}
                                        >
                                            {analytics.categoryData.map((entry) => (
                                                <Cell key={entry.name} fill={entry.color} />
                                            ))}
                                        </Pie>
                                        <Tooltip
                                            contentStyle={{
                                                backgroundColor: 'hsl(var(--card))',
                                                borderColor: 'hsl(var(--border))',
                                                borderRadius: '0.75rem',
                                                fontSize: '12px',
                                                color: 'hsl(var(--foreground))',
                                            }}
                                            formatter={(val: any) => formatKES(Number(val) || 0)}
                                        />
                                    </PieChart>
                                </ResponsiveContainer>
                                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                                    <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                                        {analytics.isCatalogFallback ? 'Catalog' : 'Total'}
                                    </span>
                                    <span className="text-xs font-extrabold font-mono tabular-nums text-foreground mt-0.5">
                                        {formatKES(analytics.categoryTotal)}
                                    </span>
                                </div>
                            </div>
                            <div className="space-y-2.5">
                                {analytics.categoryData.map((cat) => {
                                    const pct = Math.round((cat.amount / analytics.categoryTotal) * 100);
                                    return (
                                        <div key={cat.name} className="space-y-1">
                                            <div className="flex items-center justify-between text-xs">
                                                <span className="flex items-center gap-2 font-medium text-foreground truncate">
                                                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: cat.color }} />
                                                    <span className="truncate">{cat.name}</span>
                                                </span>
                                                <span className="font-mono font-bold tabular-nums text-foreground shrink-0 ml-2">{pct}%</span>
                                            </div>
                                            <div className="flex items-center justify-between text-[11px] text-muted-foreground font-mono tabular-nums">
                                                <span>{formatKES(cat.amount)}</span>
                                                <span className="font-sans">{cat.units} units</span>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                </div>
            </div>

            {/* Channel Distribution, Order Status Split, Top Products & Cross-Platform Pulse */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* Payment Channel Distribution */}
                <div className={cn(glass.section, 'lg:col-span-4 p-5')}>
                    <div className="flex items-center justify-between mb-4">
                        <div>
                            <h3 className={glass.sectionTitle}>Payment Channels</h3>
                            <p className="text-xs text-muted-foreground">Volume by checkout provider.</p>
                        </div>
                        <button
                            type="button"
                            onClick={() => onTabChange('payments')}
                            className="text-xs font-semibold text-[#1B9157] hover:underline inline-flex items-center gap-0.5"
                        >
                            Ledger <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                    </div>
                    <div className="space-y-3.5">
                        {analytics.channelData.length === 0 ? (
                            <p className="text-xs text-muted-foreground py-6 text-center">No payment channel records yet.</p>
                        ) : (
                            analytics.channelData.map((ch) => {
                                const pct = Math.round((ch.amount / analytics.channelTotal) * 100);
                                return (
                                    <div key={ch.name} className="space-y-1.5">
                                        <div className="flex items-center justify-between text-xs">
                                            <span className="font-semibold text-foreground">{ch.name}</span>
                                            <span className="text-muted-foreground font-mono tabular-nums">
                                                {formatKES(ch.amount)} · <strong className="text-foreground">{pct}%</strong>
                                            </span>
                                        </div>
                                        <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                                            <div className="h-full rounded-full bg-gradient-to-r from-[#1B9157] to-amber-500 transition-all duration-500" style={{ width: `${Math.max(pct, 3)}%` }} />
                                        </div>
                                        <p className="text-[10px] text-muted-foreground">{ch.count} transactions</p>
                                    </div>
                                );
                            })
                        )}
                    </div>
                </div>

                {/* Order Status Revenue Distribution */}
                <div className={cn(glass.section, 'lg:col-span-4 p-5')}>
                    <div className="flex items-center justify-between mb-4">
                        <div>
                            <h3 className={glass.sectionTitle}>Order Status Split</h3>
                            <p className="text-xs text-muted-foreground">Revenue across fulfillment stages.</p>
                        </div>
                        <button
                            type="button"
                            onClick={() => onTabChange('orders')}
                            className="text-xs font-semibold text-[#1B9157] hover:underline inline-flex items-center gap-0.5"
                        >
                            Orders <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                    </div>
                    {/* Combined Stacked Bar */}
                    <div className="h-2.5 w-full rounded-full bg-muted overflow-hidden flex mb-4">
                        {statusRows.map((row) => {
                            const data = analytics.statusTotals[row.key];
                            const pct = (data.amount / totalAllStatuses) * 100;
                            if (data.count === 0 || pct <= 0) return null;
                            return (
                                <div
                                    key={row.key}
                                    className={cn('h-full transition-all duration-500', row.bar)}
                                    style={{ width: `${pct}%` }}
                                    title={`${row.label}: ${formatKES(data.amount)}`}
                                />
                            );
                        })}
                    </div>
                    <div className="space-y-3">
                        {statusRows.map((row) => {
                            const data = analytics.statusTotals[row.key];
                            const pct = Math.round((data.amount / totalAllStatuses) * 100);
                            return (
                                <div key={row.key} className="space-y-1.5">
                                    <div className="flex items-center justify-between text-xs">
                                        <span className={cn('font-semibold inline-flex items-center gap-1.5', row.text)}>
                                            <span className={cn('w-2 h-2 rounded-full', row.dot)} />
                                            {row.label}
                                        </span>
                                        <span className="text-foreground font-mono font-semibold tabular-nums">
                                            {formatKES(data.amount)}{' '}
                                            <span className="text-muted-foreground font-normal">({data.count})</span>
                                        </span>
                                    </div>
                                    <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                                        <div className={cn('h-full rounded-full transition-all duration-500', row.bar)} style={{ width: `${data.count > 0 ? Math.max(pct, 4) : 0}%` }} />
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>

                {/* Top Shop Products & Cross-Platform Operations */}
                <div className={cn(glass.section, 'lg:col-span-4 p-5')}>
                    <div className="flex items-center justify-between mb-4">
                        <div>
                            <h3 className={glass.sectionTitle}>
                                {analytics.hasSalesBreakdown ? 'Top Selling Products' : 'Top Catalog SKUs'}
                            </h3>
                            <p className="text-xs text-muted-foreground">Live Shop catalog &amp; stock status.</p>
                        </div>
                        <button
                            type="button"
                            onClick={() => onTabChange('products')}
                            className="text-xs font-semibold text-[#1B9157] hover:underline inline-flex items-center gap-0.5"
                        >
                            Manage <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                    </div>
                    <div className="space-y-2.5">
                        {analytics.topProducts.length === 0 ? (
                            <p className="text-xs text-muted-foreground py-6 text-center">No Shop products loaded yet.</p>
                        ) : (
                            (() => {
                                const maxProdRev = Math.max(1, ...analytics.topProducts.map((x) => x.revenue || 0));
                                return analytics.topProducts.map((p, idx) => {
                                    const sharePct = Math.max(6, Math.round(((p.revenue || 0) / maxProdRev) * 100));
                                    const isLowStock = p.stock !== null && p.stock <= 5;
                                    return (
                                        <div
                                            key={p.name}
                                            className="p-2.5 rounded-xl bg-muted/35 hover:bg-[#1B9157]/[0.04] border border-border/60 transition-colors space-y-1.5"
                                        >
                                            <div className="flex items-center justify-between gap-2">
                                                <div className="flex items-center gap-2 min-w-0">
                                                    <span
                                                        className={cn(
                                                            'w-5 h-5 rounded-md text-[10px] font-mono font-bold flex items-center justify-center shrink-0',
                                                            idx === 0
                                                                ? 'bg-[#1B9157] text-white'
                                                                : 'bg-muted text-muted-foreground',
                                                        )}
                                                    >
                                                        {idx + 1}
                                                    </span>
                                                    <div className="min-w-0">
                                                        <p className="text-xs font-semibold text-foreground truncate">{p.name}</p>
                                                        <p className="text-[10px] text-muted-foreground truncate flex items-center gap-1">
                                                            <span>{p.category}</span>
                                                            {p.stock !== null && (
                                                                <span className={cn(isLowStock && 'text-amber-600 dark:text-amber-400 font-semibold')}>
                                                                    · {p.stock} in stock
                                                                </span>
                                                            )}
                                                        </p>
                                                    </div>
                                                </div>
                                                <div className="text-right shrink-0 font-mono tabular-nums">
                                                    <p className="text-xs font-bold text-foreground">{formatKES(p.revenue)}</p>
                                                    <p className="text-[10px] font-sans text-muted-foreground">
                                                        {p.units} {analytics.hasSalesBreakdown ? 'sold' : 'units'}
                                                    </p>
                                                </div>
                                            </div>
                                            <div className="h-1 w-full rounded-full bg-muted overflow-hidden">
                                                <div
                                                    className="h-full rounded-full bg-gradient-to-r from-[#1B9157] to-amber-500"
                                                    style={{ width: `${sharePct}%` }}
                                                />
                                            </div>
                                        </div>
                                    );
                                });
                            })()
                        )}
                    </div>
                </div>
            </div>

            {/* Cross-Platform Live Operations Summary (Shop + BeeYield Dashboard + Pollination + Audience) */}
            <div className={cn(glass.section, 'p-4')}>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 mb-3">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#1B9157] dark:text-emerald-400 inline-flex items-center gap-2">
                        <span className="relative flex h-2 w-2">
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#1B9157] opacity-60" />
                            <span className="relative inline-flex rounded-full h-2 w-2 bg-[#1B9157]" />
                        </span>
                        Cross-Platform Live Data Pulse
                    </h3>
                    <span className="text-[11px] text-muted-foreground">
                        Synced across Shop, BeeYield Dashboard, Pollination &amp; CRM
                    </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                    {[
                        { label: 'Shop Orders', value: orders.length, sub: `${products.length} products`, icon: Package, tab: 'orders' },
                        { label: 'Apiaries', value: apiaries.length, sub: `${hives.length} hives`, icon: MapPin, tab: 'apiaries' },
                        { label: 'Harvest Yield', value: `${analytics.totalHarvestKg.toFixed(1)} kg`, sub: `${batches.length} batches`, icon: Database, tab: 'harvests' },
                        { label: 'Pollination', value: pollinationRequests.length, sub: `${analytics.totalPollinationAcres} acres`, icon: Bug, tab: 'pollination' },
                        { label: 'Support Inbox', value: contacts.length, sub: 'Inquiries', icon: MessageSquare, tab: 'contact' },
                        { label: 'Newsletter', value: subscribers.length, sub: 'Subscribers', icon: Mail, tab: 'newsletter' },
                    ].map((tile) => (
                        <button
                            key={tile.label}
                            type="button"
                            onClick={() => onTabChange(tile.tab)}
                            className="p-3 rounded-xl bg-muted/35 hover:bg-[#1B9157]/[0.06] border border-border hover:border-[#1B9157]/40 text-left transition-all duration-200 hover:-translate-y-0.5 hover:shadow-sm group"
                        >
                            <div className="flex items-center justify-between mb-2">
                                <span className="p-1.5 rounded-lg bg-[#1B9157]/10 text-[#1B9157] dark:text-emerald-400 group-hover:bg-[#1B9157] group-hover:text-white transition-colors">
                                    <tile.icon className="w-3.5 h-3.5" />
                                </span>
                                <ArrowUpRight className="w-3.5 h-3.5 text-muted-foreground/60 group-hover:text-[#1B9157] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
                            </div>
                            <p className="text-base font-extrabold font-mono tabular-nums text-foreground leading-tight">{tile.value}</p>
                            <p className="text-[11px] font-semibold text-foreground/85 mt-0.5">{tile.label}</p>
                            <p className="text-[10px] text-muted-foreground">{tile.sub}</p>
                        </button>
                    ))}
                </div>
            </div>
        </div>
    );
};

export default AdminRevenueDistribution;
