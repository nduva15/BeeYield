import React, { startTransition, useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useNavigate, useLocation } from 'react-router-dom';
import {
    adminService,
    HoneyBatchInput,
    FarmerInput
} from '@/services/adminService';
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AdminDailyDataPointsPanel } from "@/components/admin/AdminDailyDataPointsPanel";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
    Loader2, Plus, RefreshCw, Package, Users, ShoppingBag,
    Database, Trash2, Edit, Shield, Crown, UserMinus,
    CheckCircle2, XCircle, Clock, AlertTriangle, LayoutDashboard,
    MessageSquare, Bug, Mail, History, TrendingUp, ChevronRight,
    Search, MapPin, Eye, Phone, Leaf, CreditCard, FileText,
    Briefcase, Globe, ChevronDown, Sparkles
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import AdminLayout from '@/components/admin/AdminLayout';
import AdminRevenueDistribution from '@/components/admin/AdminRevenueDistribution';

import { ActivityLogTab } from '@/components/admin/tabs/ActivityLogTab';
import { TracingHistoryTab } from '@/components/admin/tabs/TracingHistoryTab';
import { DocumentsRegistryTab } from '@/components/admin/tabs/DocumentsRegistryTab';
import { PaymentsTab } from '@/components/admin/tabs/PaymentsTab';
import { AccountsTab } from '@/components/admin/tabs/AccountsTab';
import { InvoicesTab } from '@/components/admin/tabs/InvoicesTab';
import { RecruitmentTab } from '@/components/admin/tabs/RecruitmentTab';
import { AdminCebaAITab } from '@/components/admin/tabs/AdminCebaAITab';
import { SUPER_ADMIN_EMAIL, PRIVATE_ADMIN_PATH } from '@/config/constants';
import { BeeYieldPageShell } from '@/components/beeyield/BeeYieldUI';
import { glass, PageHeader, GlassStatCard } from '@/components/beeyield/GlassTheme';
import { supabase } from '@/integrations/supabase/client';
import { supabaseBeeYield } from '@/lib/supabase';
import { formatBeeYieldOccupation } from '@/lib/beeyieldOnboarding';
import { FarmerProfileDrawer } from '@/components/admin/FarmerProfileDrawer';
import { FarmerHarvestsBatchesDialog, FarmerSplitModalTarget } from '@/components/admin/FarmerHarvestsBatchesDialog';
import {
    buildFallbackFarmerBundle,
    buildLinkedFarmerDirectory,
    findLinkedFarmerForEntity,
    LinkedFarmerBundle,
    safeFormatDate,
} from '@/lib/adminFarmerLinkage';

const AdminDashboard: React.FC = () => {
    const { user, beeyieldUser, cebaUser, loading: authLoading, signOut } = useAuth();
    const adminUser = cebaUser || beeyieldUser || user;
    const navigate = useNavigate();
    const location = useLocation();

    // Strict sole-admin check (never trusts client-modifiable role metadata)
    const isSuperAdminEmail = Boolean(adminUser?.email) && adminUser!.email!.trim().toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase();
    const isAdmin = isSuperAdminEmail;
    const isSuperAdmin = isSuperAdminEmail;

    const handleAdminLogout = React.useCallback(async () => {
        try {
            await signOut('all');
            await supabase?.auth?.signOut().catch(() => {});
            try {
                localStorage.removeItem('beeyield_local_user');
                localStorage.removeItem('beeyield_user');
                localStorage.removeItem('beeyield_auth_user');
            } catch {
                // ignore storage errors
            }
            toast.success('Signed out of Admin Portal');
        } catch (err) {
            console.error('Admin logout error:', err);
        } finally {
            navigate('/', { replace: true });
        }
    }, [signOut, navigate]);

    // Data States
    const [orders, setOrders] = useState<any[]>([]);
    const [payments, setPayments] = useState<any[]>([]);
    const [subscribers, setSubscribers] = useState<any[]>([]);
    const [products, setProducts] = useState<any[]>([]);
    const [batches, setBatches] = useState<any[]>([]);
    const [systemUsers, setSystemUsers] = useState<any[]>([]);
    const [pollinationRequests, setPollinationRequests] = useState<any[]>([]);
    const [contacts, setContacts] = useState<any[]>([]);
    const [farmers, setFarmers] = useState<any[]>([]);
    const [stockMovements, setStockMovements] = useState<any[]>([]);
    const [apiaries, setApiaries] = useState<any[]>([]);
    const [hives, setHives] = useState<any[]>([]);
    const [harvests, setHarvests] = useState<any[]>([]);
    const [activeTab, setActiveTab] = useState('overview');
    const handleAdminTabChange = useCallback((tab: string) => {
        startTransition(() => {
            setActiveTab(tab);
        });
    }, []);
    const navItems = useMemo(() => [
        {
            id: 'dashboard',
            label: 'Dashboard',
            icon: LayoutDashboard,
            children: [
                { id: 'overview', label: 'Overview', icon: LayoutDashboard },
                { id: 'ceba-ai', label: 'Ceba AI', icon: Sparkles },
                { id: 'activity', label: 'Activity Log', icon: History },
                { id: 'tracing', label: 'Tracing History', icon: Search },
            ]
        },
        {
            id: 'commerce',
            label: 'Commerce',
            icon: ShoppingBag,
            children: [
                { id: 'orders', label: 'Orders', icon: Package },
                { id: 'invoices', label: 'Invoices', icon: FileText },
                { id: 'payments', label: 'Payments', icon: CreditCard },
                { id: 'products', label: 'Shop', icon: ShoppingBag },
            ]
        },
        {
            id: 'directory',
            label: 'Directory',
            icon: Database,
            children: [
                { id: 'farmers', label: 'Farmers', icon: Users },
                { id: 'apiaries', label: 'Apiaries', icon: MapPin },
                { id: 'hives', label: 'Hives', icon: Leaf },
                { id: 'harvests', label: 'Harvests', icon: History },
                { id: 'accounts', label: 'User Accounts', icon: Users },
            ]
        },
        {
            id: 'content',
            label: 'Content',
            icon: MessageSquare,
            children: [
                { id: 'pollination', label: 'Pollination', icon: Bug },
                { id: 'contact', label: 'Contact', icon: MessageSquare },
                { id: 'newsletter', label: 'Newsletter', icon: Mail },
                { id: 'documents', label: 'Documents', icon: FileText },
            ]
        },
        {
            id: 'recruitment-group',
            label: 'Recruitment',
            icon: Briefcase,
            children: [
                { id: 'recruitment', label: 'Jobs & Applications', icon: Briefcase },
            ]
        },
        { id: 'batches', label: 'Traceability Batches', icon: Database },
        ...(isSuperAdmin ? [{ id: 'team', label: 'Team & Roles', icon: Shield }] : [])
    ], [isSuperAdmin]);
    const [batchYearFilter, setBatchYearFilter] = useState('all');
    const [batchHiveFilter, setBatchHiveFilter] = useState('');
    const [occupationFilter, setOccupationFilter] = useState<'all' | 'farmer' | 'apiarist' | 'pollination'>('all');
    const [overviewSearch, setOverviewSearch] = useState('');
    const [farmersSearch, setFarmersSearch] = useState('');
    const [apiarySearch, setApiarySearch] = useState('');
    const [apiaryFarmerFilter, setApiaryFarmerFilter] = useState('all');
    const [hiveSearch, setHiveSearch] = useState('');
    const [hiveApiaryFilter, setHiveApiaryFilter] = useState('all');
    const [hiveFarmerFilter, setHiveFarmerFilter] = useState('all');
    const [harvestSearch, setHarvestSearch] = useState('');
    const [harvestFarmerFilter, setHarvestFarmerFilter] = useState('all');
    const [batchSearch, setBatchSearch] = useState('');
    const [batchFarmerFilter, setBatchFarmerFilter] = useState('all');
    const [orderSearch, setOrderSearch] = useState('');
    const [orderStatusFilter, setOrderStatusFilter] = useState('all');
    const [selectedFarmerId, setSelectedFarmerId] = useState<string | null>(null);
    const [selectedFarmerFallback, setSelectedFarmerFallback] = useState<LinkedFarmerBundle | null>(null);
    const [farmerSplitTarget, setFarmerSplitTarget] = useState<FarmerSplitModalTarget | null>(null);
    const [expandedHiveFarmerKey, setExpandedHiveFarmerKey] = useState<string | null>(null);

    // Loading States
    const [isLoading, setIsLoading] = useState(true);

    // Modals
    const [isProductModalOpen, setIsProductModalOpen] = useState(false);
    const [editingProduct, setEditingProduct] = useState<any | null>(null);
    const [isBatchModalOpen, setIsBatchModalOpen] = useState(false);
    const [isStockModalOpen, setIsStockModalOpen] = useState(false);
    const [isApiaryModalOpen, setIsApiaryModalOpen] = useState(false);
    const [isHiveModalOpen, setIsHiveModalOpen] = useState(false);
    const [isHarvestModalOpen, setIsHarvestModalOpen] = useState(false);

    // Form States
    const [productForm, setProductForm] = useState({
        name: '', description: '', category: 'honey', price_kes: 0, stock_quantity: 0, images: ''
    });
    const [editingBatchId, setEditingBatchId] = useState<string | null>(null);
    const [batchForm, setBatchForm] = useState<HoneyBatchInput>({
        honey_type: '', harvest_date: '', packaged_date: '', quantity_kg: 0, processing_method: 'Raw Filtered',
        farmer_name: '', farmer_phone: '', location_county: '', apiary_name: '',
        beekeeper_name: '', beekeeper_id: '', location_region: '', latitude: 0, longitude: 0,
        quality_grade: 'A', moisture_content: 0, color_grade: '', status: 'verified'
    });
    const [stockForm, setStockForm] = useState({
        product_id: '', type: 'addition', quantity: 0, reason: ''
    });

    const [isUserModalOpen, setIsUserModalOpen] = useState(false);
    const [editingUser, setEditingUser] = useState<any | null>(null);
    const [userForm, setUserForm] = useState({
        first_name: '', last_name: '', email: '', password: '', role: 'user'
    });

    const [isFarmerModalOpen, setIsFarmerModalOpen] = useState(false);
    const [editingFarmer, setEditingFarmer] = useState<any | null>(null);
    const [farmerForm, setFarmerForm] = useState<FarmerInput>({
        name: '', phone: '', email: '', id_number: '', experience_years: 0,
        story: '', latitude: 0, longitude: 0, location_name: '',
        region: '', county: '', ward: '', certification_status: 'Pending', status: 'active'
    });

    const [editingApiary, setEditingApiary] = useState<any | null>(null);
    const [apiaryForm, setApiaryForm] = useState({
        name: '', location_name: '', county: '', region: '',
        latitude: 0, longitude: 0, farmer_id: '', status: 'active'
    });

    const [editingHive, setEditingHive] = useState<any | null>(null);
    const [hiveForm, setHiveForm] = useState({
        hive_code: '', apiary_id: '', type: 'Langstroth',
        installation_date: new Date().toISOString().split('T')[0],
        status: 'active', notes: ''
    });

    const [editingHarvest, setEditingHarvest] = useState<any | null>(null);
    const [harvestForm, setHarvestForm] = useState({
        hive_id: '',
        harvest_date: new Date().toISOString().split('T')[0],
        quantity_kg: 0,
        quality_score: 0,
        notes: '',
        farmer_id: ''
    });

    const [productVariantSizes, setProductVariantSizes] = useState<Record<string, string>>({});

    const [dashboardStats, setDashboardStats] = useState({
        totalRevenue: 0,
        pendingOrders: 0,
        totalHoneyKg: 0,
        totalAcres: 0,
        totalUsers: 0,
        totalApiaries: 0,
        totalHives: 0,
        totalFarmers: 0,
        totalHarvests: 0,
        categoryCounts: {
            honey: 0,
            learn: 0,
            sensors: 0
        }
    });

    const [loadedTabs, setLoadedTabs] = useState<Set<string>>(new Set());

    // Details Modals State
    const [selectedOrder, setSelectedOrder] = useState<any | null>(null);
    const [isOrderDetailsOpen, setIsOrderDetailsOpen] = useState(false);
    const [selectedPollination, setSelectedPollination] = useState<any | null>(null);
    const [isPollinationDetailsOpen, setIsPollinationDetailsOpen] = useState(false);
    const [selectedContact, setSelectedContact] = useState<any | null>(null);
    const [isContactDetailsOpen, setIsContactDetailsOpen] = useState(false);
    const [selectedBatch, setSelectedBatch] = useState<any | null>(null);
    const [isBatchDetailsOpen, setIsBatchDetailsOpen] = useState(false);

    const enrichAndSortBatches = React.useCallback((batchRows: any[], harvestRows: any[]) => {
        const harvestByCode = new Map(
            harvestRows
                .filter((row) => row?.batch_code)
                .map((row) => [row.batch_code, row])
        );

        return batchRows
            .map((batch) => {
                const harvest = harvestByCode.get(batch.batch_code);
                const harvestDate = harvest?.harvest_date || harvest?.date || batch.harvest_date;
                return {
                    ...batch,
                    hive_code: batch.hive_code || harvest?.hive?.hive_code || harvest?.hive_code || 'N/A',
                    harvest_year: harvestDate ? new Date(harvestDate).getFullYear() : null,
                    h_date: harvestDate,
                };
            })
            .sort((left, right) => new Date(right.h_date || 0).getTime() - new Date(left.h_date || 0).getTime());
    }, []);

    const farmerNameById = React.useMemo(
        () => Object.fromEntries(farmers.filter((row) => row?.id).map((row) => [row.id, row.name])),
        [farmers]
    );

    const apiaryNameById = React.useMemo(
        () => Object.fromEntries(apiaries.filter((row) => row?.id).map((row) => [row.id, row.name])),
        [apiaries]
    );

    const linkedFarmerDirectory = React.useMemo(
        () =>
            buildLinkedFarmerDirectory({
                farmers,
                users: systemUsers,
                apiaries,
                hives,
                harvests,
                batches,
                orders,
            }),
        [farmers, systemUsers, apiaries, hives, harvests, batches, orders]
    );

    const selectedFarmerBundle = React.useMemo(
        () => {
            if (!selectedFarmerId) return selectedFarmerFallback;
            return (
                linkedFarmerDirectory.find((b) => b.id === selectedFarmerId || b.userId === selectedFarmerId)
                || selectedFarmerFallback
            );
        },
        [selectedFarmerId, selectedFarmerFallback, linkedFarmerDirectory]
    );

    const closeFarmerDrawer = React.useCallback(() => {
        setSelectedFarmerId(null);
        setSelectedFarmerFallback(null);
    }, []);

    const openFarmerDrawer = React.useCallback((bundle: LinkedFarmerBundle | null) => {
        if (!bundle) return;
        startTransition(() => {
            setSelectedFarmerId(bundle.id);
            setSelectedFarmerFallback(bundle);
        });
    }, []);

    const openFarmerForEntity = React.useCallback(
        (entity: any) => {
            startTransition(() => {
                const matched = findLinkedFarmerForEntity(entity, linkedFarmerDirectory);
                if (matched) {
                    setSelectedFarmerId(matched.id);
                    setSelectedFarmerFallback(matched);
                    return;
                }
                const fallbackBundle = buildFallbackFarmerBundle(entity, {
                    apiaries,
                    hives,
                    harvests,
                    batches,
                    orders,
                });
                setSelectedFarmerId(fallbackBundle.id);
                setSelectedFarmerFallback(fallbackBundle);
            });
        },
        [linkedFarmerDirectory, apiaries, hives, harvests, batches, orders]
    );

    const availableBatchYears = React.useMemo(() => {
        const yrs = new Set<string>();
        batches.forEach((b) => {
            if (b.harvest_year && !Number.isNaN(b.harvest_year)) yrs.add(String(b.harvest_year));
        });
        return Array.from(yrs).sort((a, b) => Number(b) - Number(a));
    }, [batches]);

    const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

    useEffect(() => {
        if (!authLoading && !adminUser) {
            navigate(PRIVATE_ADMIN_PATH ? `${PRIVATE_ADMIN_PATH}/login` : '/', { replace: true });
        } else if (!authLoading && adminUser && isAdmin) {
            initDashboard(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [adminUser, authLoading, navigate, isAdmin]);

    // Live auto-refresh every 30s, on window focus, AND immediately via Supabase Realtime on profiles
    // so new signups, occupations (Farmer / Apiarist / Pollination), hives, locations, harvests & batches update automatically
    useEffect(() => {
        if (authLoading || !adminUser || !isAdmin) return;
        const intervalId = window.setInterval(() => {
            void initDashboard(true);
        }, 30000);
        const handleFocus = () => {
            void initDashboard(true);
        };
        window.addEventListener('focus', handleFocus);

        const channels: Array<{ client: any; ch: any }> = [];
        const subscribeProfiles = (client: any, name: string) => {
            try {
                if (!client?.channel) return;
                const ch = client
                    .channel(name)
                    .on(
                        'postgres_changes',
                        { event: '*', schema: 'public', table: 'profiles' },
                        () => {
                            void initDashboard(true);
                        }
                    )
                    .subscribe();
                channels.push({ client, ch });
            } catch {
                // ignore if realtime unavailable
            }
        };
        subscribeProfiles(supabase, 'admin-dashboard-profiles-main');
        subscribeProfiles(supabaseBeeYield, 'admin-dashboard-profiles-beeyield');

        return () => {
            window.clearInterval(intervalId);
            window.removeEventListener('focus', handleFocus);
            channels.forEach(({ client, ch }) => {
                try {
                    client.removeChannel?.(ch);
                } catch {
                    // ignore
                }
            });
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user, authLoading, isAdmin]);

    useEffect(() => {
        const params = new URLSearchParams(location.search);
        const tab = params.get('tab');
        if (tab) {
            setActiveTab(tab);
        }
    }, [location.search]);

    useEffect(() => {
        if (isAdmin && activeTab !== 'overview' && !loadedTabs.has(activeTab)) {
            loadTabData(activeTab);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeTab, isAdmin, loadedTabs]);

    const initDashboard = async (silent = false) => {
        if (!silent) setIsLoading(true);
        try {
            // Fetch unified BeeYield multi-tenant overview (every signup, farmer, location/apiary, hive, harvest, batch)
            // alongside Shop orders/products/payments/stock, Pollination, Contacts, and Newsletter subscribers.
            const [
                overviewRes,
                ordersRes,
                productsRes,
                statsRes,
                paymentsRes,
                pollinationRes,
                contactsRes,
                subscribersRes,
                stockRes,
            ] = await Promise.allSettled([
                adminService.getBeeYieldOverview(),
                adminService.getOrders(),
                adminService.getProducts(),
                adminService.getDashboardStats(),
                adminService.getPaymentTransactions(),
                adminService.getPollinationRequests(),
                adminService.getContactRequests(),
                adminService.getNewsletterSubscribers(),
                adminService.getStockMovements(),
            ]);

            const overview = overviewRes.status === 'fulfilled' ? overviewRes.value : null;
            const ordersData = ordersRes.status === 'fulfilled' && Array.isArray(ordersRes.value) ? ordersRes.value : [];
            const productsData = productsRes.status === 'fulfilled' && Array.isArray(productsRes.value) ? productsRes.value : [];
            const stats = statsRes.status === 'fulfilled' ? statsRes.value : null;
            const paymentsData = paymentsRes.status === 'fulfilled' && Array.isArray(paymentsRes.value) ? paymentsRes.value : [];
            const pollinationData = pollinationRes.status === 'fulfilled' && Array.isArray(pollinationRes.value) ? pollinationRes.value : [];
            const contactsData = contactsRes.status === 'fulfilled' && Array.isArray(contactsRes.value) ? contactsRes.value : [];
            const subscribersData = subscribersRes.status === 'fulfilled' && Array.isArray(subscribersRes.value) ? subscribersRes.value : [];
            const stockData = stockRes.status === 'fulfilled' && Array.isArray(stockRes.value) ? stockRes.value : [];

            let batchesData: any[] = [];
            let apiariesData: any[] = [];
            let hivesData: any[] = [];
            let harvestsData: any[] = [];
            let farmersData: any[] = [];
            let usersData: any[] = [];

            let syncedAt = '';
            if (overview && overview.configured) {
                usersData = Array.isArray(overview.users) ? overview.users : [];
                farmersData = Array.isArray(overview.farmers) ? overview.farmers : [];
                apiariesData = Array.isArray(overview.apiaries) ? overview.apiaries : [];
                hivesData = Array.isArray(overview.hives) ? overview.hives : [];
                harvestsData = Array.isArray(overview.harvests) ? overview.harvests : [];
                batchesData = Array.isArray(overview.batches) ? overview.batches : [];
                syncedAt = overview.synced_at || new Date().toISOString();
            } else {
                const [bRes, aRes, hRes, hrRes, fRes] = await Promise.allSettled([
                    adminService.getBatches(),
                    adminService.getApiaries(),
                    adminService.getHives(),
                    adminService.getHarvests(),
                    adminService.getFarmers(),
                ]);
                batchesData = bRes.status === 'fulfilled' && Array.isArray(bRes.value) ? bRes.value : [];
                apiariesData = aRes.status === 'fulfilled' && Array.isArray(aRes.value) ? aRes.value : [];
                hivesData = hRes.status === 'fulfilled' && Array.isArray(hRes.value) ? hRes.value : [];
                harvestsData = hrRes.status === 'fulfilled' && Array.isArray(hrRes.value) ? hrRes.value : [];
                farmersData = fRes.status === 'fulfilled' && Array.isArray(fRes.value) ? fRes.value : [];
                syncedAt = new Date().toISOString();
            }

            const sortedBatches = enrichAndSortBatches(batchesData, harvestsData);

            const ovStats = overview?.stats;
            const harvestedKgTotal = harvestsData.reduce(
                (s: number, h: any) => s + (Number(h?.quantity_kg ?? h?.weight_kg ?? 0) || 0),
                0,
            );
            const countedBatchCodes = new Set(
                harvestsData
                    .map((h: any) => String(h?.batch_code || h?.batch || '').trim().toLowerCase())
                    .filter(Boolean),
            );
            const extraBatchKgTotal = batchesData.reduce((s: number, b: any) => {
                const code = String(b?.batch_code || '').trim().toLowerCase();
                if (code && countedBatchCodes.has(code)) return s;
                return s + (Number(b?.quantity_kg ?? 0) || 0);
            }, 0);
            const reconciledHarvestAndBatchKg = harvestedKgTotal + extraBatchKgTotal;
            const totalHoneyKg = reconciledHarvestAndBatchKg;

            // Compute Shop revenue & pending counts strictly from filtered real orders + real payments (no raw/test inflation)
            const computedOrderRevenue = ordersData.reduce((sum: number, o: any) => {
                const st = String(o?.status || '').toLowerCase();
                if (st === 'cancelled' || st === 'canceled' || st === 'refunded' || st === 'failed') return sum;
                return sum + (Number(o?.total_amount ?? o?.total_kes ?? o?.total ?? 0) || 0);
            }, 0);
            const computedPaymentRevenue = paymentsData.reduce((sum: number, p: any) => {
                const st = String(p?.status || '').toLowerCase();
                if (st !== 'completed' && st !== 'paid' && st !== 'succeeded' && st !== 'success') return sum;
                return sum + (Number(p?.amount ?? 0) || 0);
            }, 0);
            const reconciledRevenue = Math.max(computedOrderRevenue, computedPaymentRevenue);
            const computedPendingOrders = ordersData.filter((o: any) => {
                const st = String(o?.status || 'pending').toLowerCase();
                return st === 'pending' || st === 'processing';
            }).length;
            const computedPollinationAcres = pollinationData.reduce(
                (sum: number, r: any) => sum + (Number(r?.acres ?? r?.farm_size_acres ?? 0) || 0),
                0,
            );

            startTransition(() => {
                setLastSyncedAt(syncedAt);
                setOrders(ordersData);
                setPayments(paymentsData);
                setProducts(productsData);
                setPollinationRequests(pollinationData);
                setContacts(contactsData);
                setSubscribers(subscribersData);
                setStockMovements(stockData);
                setBatches(sortedBatches);
                setApiaries(apiariesData);
                setHives(hivesData);
                setHarvests(harvestsData);
                setFarmers(farmersData);
                if (usersData.length > 0) {
                    setSystemUsers(usersData);
                }
                setDashboardStats({
                    totalRevenue: reconciledRevenue,
                    pendingOrders: computedPendingOrders,
                    totalHoneyKg: Number(Number(totalHoneyKg || 0).toFixed(1)),
                    totalAcres: Math.max(Number(ovStats?.total_acres || 0), computedPollinationAcres),
                    totalUsers: ovStats?.total_users ?? usersData.length,
                    totalApiaries: ovStats?.total_apiaries ?? apiariesData.length,
                    totalHives: ovStats?.total_hives ?? hivesData.length,
                    totalFarmers: ovStats?.total_farmers ?? farmersData.length,
                    totalHarvests: ovStats?.total_harvests ?? harvestsData.length,
                    categoryCounts: {
                        honey: productsData.filter((p: any) => String(p?.category || '').toLowerCase().includes('honey')).length,
                        learn: productsData.filter((p: any) => String(p?.category || '').toLowerCase().includes('learn')).length,
                        sensors: productsData.filter((p: any) => String(p?.category || '').toLowerCase().includes('sensor') || String(p?.category || '').toLowerCase().includes('iot')).length,
                    }
                });

                setLoadedTabs(prev => {
                    const next = new Set(prev);
                    ['overview', 'apiaries', 'hives', 'harvests', 'farmers', 'orders', 'products', 'batches', 'pollination', 'contact', 'newsletter', 'team'].forEach(t => next.add(t));
                    return next;
                });
            });
        } catch (error) {
            console.error("Failed to load initial stats:", error);
        } finally {
            if (!silent) setIsLoading(false);
        }
    };

    const loadTabData = async (tab: string) => {
        // Individual tab loading logic
        try {
            // console.log(`[Admin] Loading data for tab: ${tab}`);
            switch (tab) {
                case 'orders': {
                    const ordersData = await adminService.getOrders();
                    setOrders(ordersData);
                    break;
                }
                case 'products': {
                    const [productsData, stockData] = await Promise.all([
                        adminService.getProducts(),
                        adminService.getStockMovements()
                    ]);
                    setProducts(productsData);
                    setStockMovements(stockData);
                    break;
                }
                case 'batches': {
                    const [batchesData, harvestsData] = await Promise.all([
                        adminService.getBatches(),
                        adminService.getHarvests()
                    ]);
                    setHarvests(harvestsData);
                    setBatches(enrichAndSortBatches(batchesData, harvestsData));
                    break;
                }
                case 'farmers': {
                    const farmersData = await adminService.getFarmers();
                    setFarmers(farmersData);
                    break;
                }
                case 'apiaries':
                case 'hives': {
                    // These are interdependent, load both
                    const [apiariesData, hivesData] = await Promise.all([
                        adminService.getApiaries(),
                        adminService.getHives()
                    ]);
                    setApiaries(apiariesData);
                    setHives(hivesData);
                    // Also load farmers if they're needed for joins in UI
                    if (farmers.length === 0) {
                        const farmersData = await adminService.getFarmers();
                        setFarmers(farmersData);
                        setLoadedTabs(prev => new Set(prev).add('farmers'));
                    }
                    setLoadedTabs(prev => {
                        const next = new Set(prev);
                        next.add('apiaries');
                        next.add('hives');
                        return next;
                    });
                    break;
                }
                case 'harvests': {
                    const [harvestsData, hivesData, farmersData, batchesData] = await Promise.all([
                        adminService.getHarvests(),
                        adminService.getHives(),
                        adminService.getFarmers(),
                        adminService.getBatches()
                    ]);
                    setHarvests(harvestsData);
                    setHives(hivesData);
                    setFarmers(farmersData);
                    setBatches(enrichAndSortBatches(batchesData, harvestsData));
                    setLoadedTabs(prev => {
                        const next = new Set(prev);
                        next.add('harvests');
                        next.add('hives');
                        next.add('farmers');
                        return next;
                    });
                    break;
                }
                case 'pollination': {
                    const pollinationData = await adminService.getPollinationRequests();
                    setPollinationRequests(pollinationData);
                    break;
                }
                case 'contact': {
                    const contactData = await adminService.getContactRequests();
                    setContacts(contactData);
                    break;
                }
                case 'newsletter': {
                    const subscribersData = await adminService.getNewsletterSubscribers();
                    setSubscribers(subscribersData);
                    break;
                }
                case 'team': {
                    if (isSuperAdmin) {
                        const usersData = await adminService.getUsers();
                        setSystemUsers(usersData);
                    }
                    break;
                }
            }
            setLoadedTabs(prev => new Set(prev).add(tab));
        } catch (error) {
            console.error(`Failed to load data for tab ${tab}:`, error);
            toast.error(`Failed to load ${tab} data`);
        }
    };

    const loadAllData = async () => {
        setIsLoading(true);
        await initDashboard();
        // If we force a full refresh, clear loaded tabs and reload current
        setLoadedTabs(new Set(['overview']));
        if (activeTab !== 'overview') {
            await loadTabData(activeTab);
        }
        setIsLoading(false);
    };

    const handleCreateProduct = async () => {
        try {
            const payload = {
                ...productForm,
                images: productForm.images ? [productForm.images] : []
            };
            if (editingProduct) {
                await adminService.updateProduct(editingProduct.id, payload);
                toast.success("Product updated");
            } else {
                await adminService.createProduct(payload);
                toast.success("Product created");
            }
            setIsProductModalOpen(false);
            setEditingProduct(null);
            setProductForm({ name: '', description: '', category: 'honey', price_kes: 0, stock_quantity: 0, images: '' });
            loadAllData();
        } catch (error) {
            toast.error("Failed to save product");
        }
    };

    const handleDeleteProduct = async (id: string) => {
        if (confirm("Are you sure you want to delete this product?")) {
            try {
                await adminService.deleteProduct(id);

                // Log product deletion
                adminService.logActivity({
                    activity_type: 'inventory',
                    action: 'deleted',
                    entity_type: 'product',
                    entity_reference: id
                }).catch(() => { });

                toast.success("Product deleted");
                loadAllData();
            } catch (error) {
                toast.error("Failed to delete product");
            }
        }
    };

    const handleEditProduct = (product: any) => {
        setEditingProduct(product);
        setProductForm({
            name: product.name,
            description: product.description,
            category: product.category,
            price_kes: product.variants?.[0]?.price_kes || 0,
            stock_quantity: product.variants?.[0]?.stock_quantity || 0,
            images: product.images?.[0] || ''
        });
        setIsProductModalOpen(true);
    };

    const handleSaveBatch = async () => {
        try {
            if (editingBatchId) {
                await adminService.updateBatch(editingBatchId, batchForm);

                // Log batch update
                adminService.logActivity({
                    activity_type: 'traceability',
                    action: 'updated',
                    entity_type: 'batch',
                    entity_reference: editingBatchId,
                    metadata: { honey_type: batchForm.honey_type }
                }).catch(() => { });

                toast.success("Batch record updated");
            } else {
                await adminService.createBatch(batchForm);

                // Log batch creation
                adminService.logActivity({
                    activity_type: 'traceability',
                    action: 'created',
                    entity_type: 'batch',
                    entity_reference: batchForm.apiary_name,
                    metadata: { honey_type: batchForm.honey_type }
                }).catch(() => { });

                toast.success("Batch record created");
            }
            setIsBatchModalOpen(false);
            setEditingBatchId(null);
            setBatchForm({
                honey_type: '', harvest_date: '', packaged_date: '', quantity_kg: 0, processing_method: 'Raw Filtered',
                farmer_name: '', farmer_phone: '', location_county: '', apiary_name: '',
                beekeeper_name: '', beekeeper_id: '', location_region: '', latitude: 0, longitude: 0,
                quality_grade: 'A', moisture_content: 0, color_grade: ''
            });
            loadAllData();
        } catch (error) {
            toast.error(editingBatchId ? "Failed to update batch" : "Failed to create batch");
        }
    };

    const handleUpdateBatch = async (id: string, data: any) => {
        try {
            await adminService.updateBatch(id, data);
            toast.success("Batch updated");
            loadAllData();
        } catch (error) {
            toast.error("Failed to update batch");
        }
    };

    const handleDeleteBatch = async (id: string) => {
        if (confirm("Permanently remove this batch history?")) {
            try {
                await adminService.deleteBatch(id);

                // Log batch deletion
                adminService.logActivity({
                    activity_type: 'traceability',
                    action: 'deleted',
                    entity_type: 'batch',
                    entity_reference: id
                }).catch(() => { });

                toast.success("Batch entry removed");
                loadAllData();
            } catch (error) {
                toast.error("Failed to remove batch");
            }
        }
    };

    const handleEditBatch = (batch: any) => {
        // Populate the batch form with existing data
        setBatchForm({
            honey_type: batch.honey_type || '',
            harvest_date: batch.harvest_date || '',
            packaged_date: batch.packaged_date || '',
            quantity_kg: batch.quantity_kg || 0,
            processing_method: batch.processing_method || 'Raw Filtered',
            farmer_name: batch.farmer_name || '',
            farmer_phone: batch.farmer_phone || '',
            location_county: batch.location_county || '',
            apiary_name: batch.apiary_name || '',
            beekeeper_name: batch.beekeeper_name || '',
            beekeeper_id: batch.beekeeper_id || '',
            location_region: batch.location_region || '',
            latitude: batch.latitude || 0,
            longitude: batch.longitude || 0,
            quality_grade: batch.quality_grade || 'A',
            moisture_content: batch.moisture_content || 0,
            color_grade: batch.color_grade || ''
        });
        // We need a way to track we are editing. 
        // For now, I'll just open the modal. But wait, handleCreateBatch calls createBatch.
        // I need to add an 'editingBatchId' state or similar.
        setEditingBatchId(batch.id);
        setIsBatchModalOpen(true);
    };


    const handleCreateStockMovement = async () => {
        try {
            await adminService.createStockMovement(stockForm);
            toast.success("Stock movement recorded");
            setIsStockModalOpen(false);
            setStockForm({ product_id: '', type: 'addition', quantity: 0, reason: '' });
            loadAllData();
        } catch (error) {
            toast.error("Failed to record stock movement");
        }
    };

    const handleUpdateOrderStatus = async (orderId: string, newStatus: string) => {
        try {
            await adminService.updateOrderStatus(orderId, newStatus);

            // Log order status update
            adminService.logActivity({
                activity_type: 'commerce',
                action: 'updated',
                entity_type: 'order_status',
                entity_reference: orderId,
                metadata: { new_status: newStatus }
            }).catch(() => { });

            toast.success(`Order status updated to ${newStatus}`);
            loadAllData();
        } catch (error) {
            toast.error("Failed to update order status");
        }
    };

    const handleDeleteOrder = async (orderId: string) => {
        if (confirm("Are you sure you want to delete this order?")) {
            try {
                await adminService.deleteOrder(orderId);
                toast.success("Order deleted");
                loadAllData();
            } catch (error) {
                toast.error("Failed to delete order");
            }
        }
    };

    const handleViewOrder = (order: any) => {
        setSelectedOrder(order);
        setIsOrderDetailsOpen(true);
    };

    const handleDeletePollination = async (id: string) => {
        if (confirm("Delete this pollination request?")) {
            try {
                await adminService.deletePollinationRequest(id);
                toast.success("Request deleted");
                loadAllData();
            } catch (error) {
                toast.error("Failed to delete request");
            }
        }
    };

    const handleViewPollination = (req: any) => {
        setSelectedPollination(req);
        setIsPollinationDetailsOpen(true);
    };

    const handleDeleteContact = async (id: string) => {
        if (confirm("Delete this contact message?")) {
            try {
                await adminService.deleteContactRequest(id);
                toast.success("Message deleted");
                loadAllData();
            } catch (error) {
                toast.error("Failed to delete message");
            }
        }
    };

    const handleViewContact = (contact: any) => {
        setSelectedContact(contact);
        setIsContactDetailsOpen(true);
    };

    const handleViewBatch = (batch: any) => {
        setSelectedBatch(batch);
        setIsBatchDetailsOpen(true);
    };

    const handleDeleteSubscriber = async (id: string) => {
        if (confirm("Remove this subscriber?")) {
            try {
                await adminService.deleteNewsletterSubscriber(id);
                toast.success("Subscriber removed");
                loadAllData();
            } catch (error) {
                toast.error("Failed to remove subscriber");
            }
        }
    };

    const handleUpdateUserRole = async (userId: string, newRole: string) => {
        try {
            await adminService.updateUserRole(userId, newRole);

            // Log user role update
            adminService.logActivity({
                activity_type: 'account',
                action: 'updated',
                entity_type: 'user_role',
                entity_reference: userId,
                metadata: { new_role: newRole }
            }).catch(() => { });

            toast.success(`User role updated to ${newRole}`);
            loadAllData();
        } catch (error) {
            toast.error("Failed to update user role");
        }
    };

    const handleDeleteUser = async (userId: string) => {
        if (confirm("Permanently delete this user? This cannot be undone.")) {
            try {
                await adminService.deleteUser(userId);

                // Log user deletion
                adminService.logActivity({
                    activity_type: 'account',
                    action: 'deleted',
                    entity_type: 'user',
                    entity_reference: userId
                }).catch(() => { });

                toast.success("User deleted successfully");
                loadAllData();
            } catch (error) {
                toast.error("Failed to delete user");
            }
        }
    };

    const handleEditUser = (user: any) => {
        setEditingUser(user);
        setUserForm({
            first_name: user.first_name || '',
            last_name: user.last_name || '',
            email: user.email || '',
            password: '',
            role: user.role || 'user'
        });
        setIsUserModalOpen(true);
    };

    const handleSaveUser = async () => {
        try {
            if (!userForm.email || (!editingUser && !userForm.password)) {
                toast.error("Please fill in all required fields");
                return;
            }

            if (editingUser) {
                const { password, ...updateData } = userForm;
                await adminService.updateUser(editingUser.id, updateData);

                // Log user update
                adminService.logActivity({
                    activity_type: 'account',
                    action: 'updated',
                    entity_type: 'user',
                    entity_reference: editingUser.id
                }).catch(() => { });

                toast.success("User updated successfully");
            } else {
                await adminService.createUser(userForm);

                // Log user creation
                adminService.logActivity({
                    activity_type: 'account',
                    action: 'created',
                    entity_type: 'user',
                    entity_reference: userForm.email
                }).catch(() => { });

                toast.success("New team member added");
            }
            setIsUserModalOpen(false);
            setEditingUser(null);
            setUserForm({ first_name: '', last_name: '', email: '', password: '', role: 'user' });
            loadAllData();
        } catch (error) {
            toast.error(editingUser ? "Failed to update user" : "Failed to create user");
        }
    };

    const handleSaveFarmer = async () => {
        if (!farmerForm.name.trim()) {
            toast.error("Full name is required");
            return;
        }
        try {
            if (editingFarmer) {
                await adminService.updateFarmer(editingFarmer.id, {
                    ...farmerForm,
                    user_id: editingFarmer.user_id || undefined,
                    farmer_record_id: editingFarmer.farmer_record_id || undefined,
                    original_email: editingFarmer.email || undefined,
                });

                // Log farmer update
                adminService.logActivity({
                    activity_type: 'directory',
                    action: 'updated',
                    entity_type: 'farmer',
                    entity_reference: editingFarmer.id,
                    metadata: { name: farmerForm.name }
                }).catch(() => { });

                toast.success("Farmer profile updated");
            } else {
                await adminService.createFarmer(farmerForm);

                // Log farmer creation
                adminService.logActivity({
                    activity_type: 'directory',
                    action: 'created',
                    entity_type: 'farmer',
                    entity_reference: farmerForm.id_number,
                    metadata: { name: farmerForm.name }
                }).catch(() => { });

                toast.success("Farmer registration complete");
            }
            setIsFarmerModalOpen(false);
            setEditingFarmer(null);
            setFarmerForm({
                name: '', phone: '', email: '', id_number: '', experience_years: 0,
                story: '', latitude: 0, longitude: 0, location_name: '',
                region: '', county: '', ward: ''
            });
            loadAllData();
        } catch (error: any) {
            const detail = error?.message || error?.detail;
            const baseMsg = editingFarmer ? "Failed to update profile" : "Failed to register farmer";
            toast.error(detail ? `${baseMsg}: ${detail}` : baseMsg);
        }
    };

    const handleEditFarmer = (farmer: any) => {
        setEditingFarmer(farmer);
        setFarmerForm({
            name: farmer.full_name || farmer.name || '',
            phone: farmer.phone || '',
            email: farmer.email || '',
            id_number: farmer.id_number || '',
            experience_years: Number(farmer.experience_years) || 0,
            story: farmer.story || farmer.bio || '',
            latitude: typeof farmer.latitude === 'number' ? farmer.latitude : 0,
            longitude: typeof farmer.longitude === 'number' ? farmer.longitude : 0,
            location_name: farmer.location_name || farmer.region || farmer.county || '',
            region: farmer.region || '',
            county: farmer.county || '',
            ward: farmer.ward || ''
        });
        setIsFarmerModalOpen(true);
    };

    const handleDeleteFarmer = async (id: string) => {
        if (confirm("Permanently remove this farmer record?")) {
            try {
                await adminService.deleteFarmer(id);

                // Log farmer deletion
                adminService.logActivity({
                    activity_type: 'directory',
                    action: 'deleted',
                    entity_type: 'farmer',
                    entity_reference: id
                }).catch(() => { });

                toast.success("Farmer record removed");
                loadAllData();
            } catch (error) {
                toast.error("Failed to remove farmer");
            }
        }
    };

    const handleSaveApiary = async () => {
        try {
            if (editingApiary) {
                await adminService.updateApiary(editingApiary.id, apiaryForm);

                // Log apiary update
                adminService.logActivity({
                    activity_type: 'directory',
                    action: 'updated',
                    entity_type: 'apiary',
                    entity_reference: editingApiary.id,
                    metadata: { name: apiaryForm.name }
                }).catch(() => { });

                toast.success("Apiary updated");
            } else {
                await adminService.createApiary(apiaryForm);

                // Log apiary creation
                adminService.logActivity({
                    activity_type: 'directory',
                    action: 'created',
                    entity_type: 'apiary',
                    entity_reference: apiaryForm.name
                }).catch(() => { });

                toast.success("Apiary registered");
            }
            setIsApiaryModalOpen(false);
            setEditingApiary(null);
            setApiaryForm({
                name: '', location_name: '', county: '', region: '',
                latitude: 0, longitude: 0, farmer_id: '', status: 'active'
            });
            loadAllData();
        } catch (error) {
            toast.error(editingApiary ? "Failed to update apiary" : "Failed to register apiary");
        }
    };

    const handleEditApiary = (apiary: any) => {
        setEditingApiary(apiary);
        setApiaryForm({
            name: apiary.name || '',
            location_name: apiary.location_name || '',
            county: apiary.county || '',
            region: apiary.region || '',
            latitude: apiary.latitude || 0,
            longitude: apiary.longitude || 0,
            farmer_id: apiary.farmer_id || '',
            status: apiary.status || 'active'
        });
        setIsApiaryModalOpen(true);
    };

    const handleDeleteApiary = async (id: string) => {
        if (confirm("Delete this apiary and all associated records?")) {
            try {
                await adminService.deleteApiary(id);

                // Log apiary deletion
                adminService.logActivity({
                    activity_type: 'directory',
                    action: 'deleted',
                    entity_type: 'apiary',
                    entity_reference: id
                }).catch(() => { });

                toast.success("Apiary removed");
                loadAllData();
            } catch (error) {
                toast.error("Failed to remove apiary");
            }
        }
    };

    const handleSaveHive = async () => {
        try {
            if (editingHive) {
                await adminService.updateHive(editingHive.id, hiveForm);

                // Log hive update
                adminService.logActivity({
                    activity_type: 'directory',
                    action: 'updated',
                    entity_type: 'hive',
                    entity_reference: editingHive.id,
                    metadata: { hive_code: hiveForm.hive_code }
                }).catch(() => { });

                toast.success("Hive record updated");
            } else {
                await adminService.createHive(hiveForm);

                // Log hive creation
                adminService.logActivity({
                    activity_type: 'directory',
                    action: 'created',
                    entity_type: 'hive',
                    entity_reference: hiveForm.hive_code
                }).catch(() => { });

                toast.success("New hive registered");
            }
            setIsHiveModalOpen(false);
            setEditingHive(null);
            setHiveForm({
                hive_code: '', apiary_id: '', type: 'Langstroth',
                installation_date: new Date().toISOString().split('T')[0],
                status: 'active', notes: ''
            });
            loadAllData();
        } catch (error) {
            toast.error(editingHive ? "Failed to update hive" : "Failed to register hive");
        }
    };

    const handleEditHive = (hive: any) => {
        setEditingHive(hive);
        setHiveForm({
            hive_code: hive.hive_code || '',
            apiary_id: hive.apiary_id || '',
            type: hive.type || 'Langstroth',
            installation_date: hive.installation_date || new Date().toISOString().split('T')[0],
            status: hive.status || 'active',
            notes: hive.notes || ''
        });
        setIsHiveModalOpen(true);
    };

    const handleDeleteHive = async (id: string) => {
        if (confirm("Permanently decommission this hive?")) {
            try {
                await adminService.deleteHive(id);

                // Log hive deletion
                adminService.logActivity({
                    activity_type: 'directory',
                    action: 'deleted',
                    entity_type: 'hive',
                    entity_reference: id
                }).catch(() => { });

                toast.success("Hive decommissioned");
                loadAllData();
            } catch (error) {
                toast.error("Failed to decommission hive");
            }
        }
    };

    const handleSaveHarvest = async () => {
        try {
            if (editingHarvest) {
                await adminService.updateHarvest(editingHarvest.id, harvestForm);
                toast.success("Harvest record updated");
            } else {
                await adminService.createHarvest(harvestForm);
                toast.success("New harvest recorded");
            }
            setIsHarvestModalOpen(false);
            setEditingHarvest(null);
            setHarvestForm({
                hive_id: '',
                harvest_date: new Date().toISOString().split('T')[0],
                quantity_kg: 0,
                quality_score: 0,
                notes: '',
                farmer_id: ''
            });
            loadAllData();
        } catch (error) {
            toast.error(editingHarvest ? "Failed to update harvest" : "Failed to record harvest");
        }
    };

    const handleEditHarvest = (harvest: any) => {
        setEditingHarvest(harvest);
        setHarvestForm({
            hive_id: harvest.hive_id || '',
            harvest_date: harvest.harvest_date || harvest.date || new Date().toISOString().split('T')[0],
            quantity_kg: harvest.quantity_kg || harvest.weight_kg || 0,
            quality_score: harvest.quality_score || 95,
            notes: harvest.notes || '',
            farmer_id: harvest.farmer_id || ''
        });
        setIsHarvestModalOpen(true);
    };

    const handleDeleteHarvest = async (id: string) => {
        if (confirm("Permanently delete this harvest record?")) {
            try {
                await adminService.deleteHarvest(id);
                toast.success("Harvest record deleted");
                loadAllData();
            } catch (error) {
                toast.error("Failed to delete harvest record");
            }
        }
    };


    if (authLoading || isLoading) {
        return (
            <BeeYieldPageShell className="flex flex-col justify-center items-center h-screen bg-muted/10 space-y-4 m-0">
                <Loader2 className="h-12 w-12 animate-spin text-primary" />
                <p className="text-sm font-medium animate-pulse text-muted-foreground">Loading dashboard...</p>
            </BeeYieldPageShell>
        );
    }

    if (!isAdmin) {
        return (
            <BeeYieldPageShell className="flex flex-col justify-center items-center h-screen bg-muted/10 space-y-4 m-0">
                <Shield className="h-16 w-16 text-destructive animate-pulse" />
                <h2 className="text-2xl font-bold">Restricted Access</h2>
                <p className="text-muted-foreground">You do not have permission to access administration pages.</p>
                <Button onClick={() => navigate('/')} className="rounded-xl px-8 shadow-lg">Return Home</Button>
            </BeeYieldPageShell>
        );
    }

    const getStatusLabel = (status: string) => {
        switch (status) {
            case 'pending': return <Badge variant="outline" className="bg-yellow-500/10 text-yellow-600 border-yellow-200"><Clock className="w-3 h-3 mr-1" /> Pending</Badge>;
            case 'processing': return <Badge variant="outline" className="bg-blue-500/10 text-blue-600 border-blue-200"><RefreshCw className="w-3 h-3 mr-1" /> Processing</Badge>;
            case 'shipped': return <Badge variant="outline" className="bg-purple-500/10 text-purple-600 border-purple-200"><Package className="w-3 h-3 mr-1" /> Shipped</Badge>;
            case 'completed': return <Badge variant="outline" className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"><CheckCircle2 className="w-3 h-3 mr-1" /> Completed</Badge>;
            case 'cancelled': return <Badge variant="outline" className="bg-red-500/10 text-red-600 border-red-200"><XCircle className="w-3 h-3 mr-1" /> Cancelled</Badge>;
            default: return <Badge variant="outline">{status}</Badge>;
        }
    };



    return (
        <AdminLayout
            activeTab={activeTab}
            onTabChange={handleAdminTabChange}
            onLogout={handleAdminLogout}
            navItems={navItems}
            onRefresh={loadAllData}
        >
                <div className="space-y-5 animate-in fade-in duration-500">
                    <Tabs value={activeTab} onValueChange={handleAdminTabChange} className="w-full space-y-6">
                        {/* Hide original TabsList as we use Sidebar */}
                        <div className="hidden">
                            <TabsList>
                                <TabsTrigger value="overview">Overview</TabsTrigger>
                                <TabsTrigger value="ceba-ai">Ceba AI</TabsTrigger>
                                <TabsTrigger value="orders">Orders</TabsTrigger>
                                <TabsTrigger value="products">Shop</TabsTrigger>
                                <TabsTrigger value="batches">Traceability Batches</TabsTrigger>
                                <TabsTrigger value="farmers">Farmers</TabsTrigger>
                                <TabsTrigger value="apiaries">Apiaries</TabsTrigger>
                                <TabsTrigger value="hives">Hives</TabsTrigger>
                                <TabsTrigger value="pollination">Pollination</TabsTrigger>
                                <TabsTrigger value="contact">Contact</TabsTrigger>
                                <TabsTrigger value="newsletter">Newsletter</TabsTrigger>
                                {isSuperAdmin && <TabsTrigger value="team">Team</TabsTrigger>}
                            </TabsList>
                        </div>

                        <TabsContent value="ceba-ai" className="space-y-5">
                            {activeTab === 'ceba-ai' && (<>
                            <AdminDailyDataPointsPanel
                                registeredUsers={systemUsers}
                                farmers={farmers}
                                apiaries={apiaries}
                                hives={hives}
                            />
                            <AdminCebaAITab
                                orders={orders}
                                contacts={contacts}
                                subscribers={subscribers}
                                pollinationRequests={pollinationRequests}
                                onNavigateTab={setActiveTab}
                            />
                            </>)}
                        </TabsContent>

                        <TabsContent value="overview" className="space-y-5">
                            {activeTab === 'overview' && (<>
                            <PageHeader
                                icon={LayoutDashboard}
                                label="Management Console"
                                title="Admin Overview"
                                subtitle="Centralized BeeYield intelligence hub — live signups, linked partner production, traceability batches, and shop performance."
                                actions={
                                    <div className="flex items-center gap-2.5">
                                        {lastSyncedAt && (
                                            <span className="text-[11px] font-medium text-muted-foreground hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-muted/40 border border-border">
                                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                                Synced {new Date(lastSyncedAt).toLocaleTimeString()}
                                            </span>
                                        )}
                                        <button type="button" onClick={loadAllData} className={glass.btnSecondary}>
                                            <RefreshCw className="w-3.5 h-3.5" /> Refresh
                                        </button>
                                    </div>
                                }
                            />
                            <AdminDailyDataPointsPanel
                                registeredUsers={systemUsers}
                                farmers={farmers}
                                apiaries={apiaries}
                                hives={hives}
                            />

                            {/* Primary KPI Strip */}
                            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3.5">
                                <GlassStatCard
                                    label="Total Revenue (KES)"
                                    value={dashboardStats.totalRevenue.toLocaleString()}
                                    icon={CreditCard}
                                    color="text-emerald-500"
                                />
                                <GlassStatCard
                                    label="Pending Orders"
                                    value={dashboardStats.pendingOrders}
                                    icon={Package}
                                    color="text-[#f59e0b]"
                                    index={1}
                                />
                                <GlassStatCard
                                    label="Registered Partners"
                                    value={linkedFarmerDirectory.length || dashboardStats.totalFarmers}
                                    icon={Users}
                                    color="text-sky-500"
                                    index={2}
                                />
                                <GlassStatCard
                                    label="Apiaries & Hives"
                                    value={`${dashboardStats.totalApiaries} · ${dashboardStats.totalHives}`}
                                    icon={MapPin}
                                    color="text-amber-500"
                                    index={3}
                                />
                                <GlassStatCard
                                    label="Honey Yield"
                                    value={`${dashboardStats.totalHoneyKg} kg`}
                                    icon={Database}
                                    color="text-emerald-600 dark:text-emerald-400"
                                    index={4}
                                />
                            </div>

                            {/* Live Signups & Linked Per-Farmer Operations Directory */}
                            <div className={cn(glass.section, "p-0 overflow-hidden")}>
                                <div className="px-5 py-4 border-b border-border bg-muted/20 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                                    <div>
                                        <h3 className={glass.sectionTitle}>Live Partners, Accounts &amp; Linked Operations</h3>
                                        <p className="text-xs text-muted-foreground mt-0.5">
                                            Click any partner row to inspect their linked account details, apiaries, hives, harvests, batches, and shop orders.
                                        </p>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-2">
                                        <div className="relative w-full sm:w-52">
                                            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                                            <Input
                                                value={overviewSearch}
                                                onChange={(e) => setOverviewSearch(e.target.value)}
                                                placeholder="Search partner or email..."
                                                className="h-8 pl-8 text-xs rounded-lg bg-background border-border"
                                            />
                                        </div>
                                        {(['all', 'farmer', 'apiarist', 'pollination'] as const).map((occKey) => {
                                            const count =
                                                occKey === 'all'
                                                    ? linkedFarmerDirectory.length
                                                    : linkedFarmerDirectory.filter((b) => b.occupation === occKey).length;
                                            const active = occupationFilter === occKey;
                                            return (
                                                <button
                                                    key={occKey}
                                                    type="button"
                                                    onClick={() => setOccupationFilter(occKey)}
                                                    className={cn(
                                                        "px-2.5 py-1 rounded-lg text-xs font-semibold transition-all border",
                                                        active
                                                            ? "bg-amber-500/15 border-amber-500/40 text-foreground"
                                                            : "bg-background border-border text-muted-foreground hover:text-foreground hover:bg-muted/60"
                                                    )}
                                                >
                                                    {occKey === 'all' ? 'All' : formatBeeYieldOccupation(occKey)} ({count})
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                                <div className="overflow-x-auto">
                                    <table className="w-full text-xs text-left">
                                        <thead className="bg-amber-500/[0.07] dark:bg-amber-500/10 text-[11px] font-bold uppercase tracking-wider text-muted-foreground border-b border-border/80">
                                            <tr>
                                                <th className="px-4 py-3">Partner / Account</th>
                                                <th className="px-4 py-3">Occupation</th>
                                                <th className="px-4 py-3">Location / Farm</th>
                                                <th className="px-4 py-3 text-right">Acres</th>
                                                <th className="px-4 py-3 text-right">Apiaries / Hives</th>
                                                <th className="px-4 py-3 text-right">Harvest Yield</th>
                                                <th className="px-4 py-3 text-right">Batches</th>
                                                <th className="px-4 py-3 text-right">Joined</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-border/60">
                                            {(() => {
                                                const q = overviewSearch.trim().toLowerCase();
                                                const visiblePartners = linkedFarmerDirectory.filter((b) => {
                                                    if (occupationFilter !== 'all' && b.occupation !== occupationFilter) return false;
                                                    if (!q) return true;
                                                    return [b.name, b.email, b.phone, b.farmName, b.locationDisplay, b.idNumber]
                                                        .filter(Boolean)
                                                        .join(' ')
                                                        .toLowerCase()
                                                        .includes(q);
                                                });
                                                if (visiblePartners.length === 0) {
                                                    return (
                                                        <tr>
                                                            <td colSpan={8} className="px-4 py-10 text-center text-muted-foreground">
                                                                No BeeYield partners match the current filter.
                                                            </td>
                                                        </tr>
                                                    );
                                                }
                                                return visiblePartners.slice(0, 20).map((b) => {
                                                    const initials = b.name
                                                        .split(/\s+/)
                                                        .map((part) => part[0])
                                                        .join('')
                                                        .slice(0, 2)
                                                        .toUpperCase();
                                                    return (
                                                        <tr
                                                            key={b.id}
                                                            onClick={() => openFarmerDrawer(b)}
                                                            className="hover:bg-amber-500/5 transition-colors cursor-pointer group"
                                                        >
                                                            <td className="px-4 py-3">
                                                                <div className="flex items-center gap-2.5">
                                                                    <div className="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-500/25 text-[#f59e0b] flex items-center justify-center font-bold text-[11px] shrink-0">
                                                                        {initials || 'BP'}
                                                                    </div>
                                                                    <div className="min-w-0">
                                                                        <div className="font-bold text-foreground truncate group-hover:text-[#f59e0b] transition-colors">
                                                                            {b.name}
                                                                        </div>
                                                                        <div className="text-[11px] text-muted-foreground flex items-center gap-1.5">
                                                                            <span className="truncate max-w-[180px]">{b.email || '—'}</span>
                                                                            {b.provider && (
                                                                                <span className="px-1.5 py-0.5 rounded bg-muted text-[11px] uppercase font-semibold">
                                                                                    {b.provider}
                                                                                </span>
                                                                            )}
                                                                        </div>
                                                                    </div>
                                                                </div>
                                                            </td>
                                                            <td className="px-4 py-3">
                                                                <span
                                                                    className={cn(
                                                                        "inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold uppercase tracking-wide border",
                                                                        b.occupation === 'farmer'
                                                                            ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                                                                            : b.occupation === 'apiarist'
                                                                            ? "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30"
                                                                            : b.occupation === 'pollination'
                                                                            ? "bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/30"
                                                                            : "bg-muted text-muted-foreground border-border"
                                                                    )}
                                                                >
                                                                    {b.occupationLabel}
                                                                </span>
                                                                {b.heardFrom && (
                                                                    <div className="text-xs text-muted-foreground mt-0.5 truncate max-w-[130px]" title={`Heard via ${b.heardFrom}`}>
                                                                        via {b.heardFrom}
                                                                    </div>
                                                                )}
                                                            </td>
                                                            <td className="px-4 py-3">
                                                                <div className="font-medium text-foreground truncate max-w-[180px]">
                                                                    {b.farmName || b.locationDisplay}
                                                                </div>
                                                                {b.farmName && b.locationDisplay !== '—' && (
                                                                    <div className="text-xs text-muted-foreground truncate max-w-[180px]">
                                                                        {b.locationDisplay}
                                                                    </div>
                                                                )}
                                                            </td>
                                                            <td className="px-4 py-3 text-right font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                                                                {b.acres > 0 ? b.acres.toFixed(1) : '—'}
                                                            </td>
                                                            <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                                                                <span className="font-bold text-foreground">{b.apiaries.length}</span>
                                                                <span className="text-muted-foreground"> / {b.hives.length}</span>
                                                            </td>
                                                            <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                                                                <span className="font-bold text-[#f59e0b]">{b.totalHarvestKg.toFixed(1)} kg</span>
                                                                <span className="text-muted-foreground ml-1">({b.harvests.length})</span>
                                                            </td>
                                                            <td className="px-4 py-3 text-right font-bold text-foreground tabular-nums">
                                                                {b.batches.length}
                                                            </td>
                                                            <td className="px-4 py-3 text-right text-muted-foreground whitespace-nowrap tabular-nums">
                                                                <span className="inline-flex items-center gap-1">
                                                                    {safeFormatDate(b.createdAt)}
                                                                    <ChevronRight className="w-3.5 h-3.5 text-muted-foreground/40 group-hover:text-[#f59e0b] group-hover:translate-x-0.5 transition-all" />
                                                                </span>
                                                            </td>
                                                        </tr>
                                                    );
                                                });
                                            })()}
                                        </tbody>
                                    </table>
                                </div>
                                {linkedFarmerDirectory.length > 20 && (
                                    <div className="px-5 py-3 border-t border-border bg-muted/20 flex items-center justify-between text-xs">
                                        <span className="text-muted-foreground">
                                            Showing top 20 of {linkedFarmerDirectory.length} linked partners
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() => setActiveTab('farmers')}
                                            className="font-semibold text-[#f59e0b] hover:underline"
                                        >
                                            Open Full Partner Directory →
                                        </button>
                                    </div>
                                )}
                            </div>

                            {/* Extensive Revenue Distribution & Cross-Platform Analytics (Shop + Payments + Dashboard) */}
                            <AdminRevenueDistribution
                                orders={orders}
                                products={products}
                                payments={payments}
                                pollinationRequests={pollinationRequests}
                                contacts={contacts}
                                subscribers={subscribers}
                                apiaries={apiaries}
                                hives={hives}
                                harvests={harvests}
                                batches={batches}
                                onTabChange={setActiveTab}
                            />

                            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                                {/* Platform Audience */}
                                <div className="lg:col-span-4">
                                    <div className={cn(glass.section, "p-5 h-full flex flex-col justify-between")}>
                                        <div>
                                            <h3 className={glass.sectionTitle}>Network Pulse</h3>
                                            <p className="text-xs text-muted-foreground mt-0.5 mb-5">Real-time counts across BeeYield directories.</p>
                                        </div>

                                        <div className="space-y-3">
                                            <button
                                                type="button"
                                                onClick={() => setActiveTab('accounts')}
                                                className="w-full flex justify-between items-center p-3 rounded-xl bg-muted/30 hover:bg-muted/50 border border-border transition-colors text-left"
                                            >
                                                <div className="flex items-center gap-3">
                                                    <div className="w-9 h-9 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                                                        <Users className="w-4 h-4" />
                                                    </div>
                                                    <div>
                                                        <p className="text-xs font-bold text-foreground">Registered Accounts</p>
                                                        <p className="text-[11px] text-muted-foreground">Live BeeYield identities</p>
                                                    </div>
                                                </div>
                                                <span className="text-lg font-bold text-foreground tabular-nums">{dashboardStats.totalUsers}</span>
                                            </button>

                                            <button
                                                type="button"
                                                onClick={() => setActiveTab('farmers')}
                                                className="w-full flex justify-between items-center p-3 rounded-xl bg-muted/30 hover:bg-muted/50 border border-border transition-colors text-left"
                                            >
                                                <div className="flex items-center gap-3">
                                                    <div className="w-9 h-9 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-[#f59e0b]">
                                                        <Leaf className="w-4 h-4" />
                                                    </div>
                                                    <div>
                                                        <p className="text-xs font-bold text-foreground">Partners &amp; Farmers</p>
                                                        <p className="text-[11px] text-muted-foreground">{dashboardStats.totalHarvests} harvests · {batches.length} batches</p>
                                                    </div>
                                                </div>
                                                <span className="text-lg font-bold text-foreground tabular-nums">{linkedFarmerDirectory.length || dashboardStats.totalFarmers}</span>
                                            </button>

                                            <button
                                                type="button"
                                                onClick={() => setActiveTab('newsletter')}
                                                className="w-full flex justify-between items-center p-3 rounded-xl bg-muted/30 hover:bg-muted/50 border border-border transition-colors text-left"
                                            >
                                                <div className="flex items-center gap-3">
                                                    <div className="w-9 h-9 rounded-lg bg-sky-500/10 border border-sky-500/20 flex items-center justify-center text-sky-500">
                                                        <Mail className="w-4 h-4" />
                                                    </div>
                                                    <div>
                                                        <p className="text-xs font-bold text-foreground">Newsletter Subscribers</p>
                                                        <p className="text-[11px] text-muted-foreground">Active mailing audience</p>
                                                    </div>
                                                </div>
                                                <span className="text-lg font-bold text-foreground tabular-nums">{subscribers.length}</span>
                                            </button>
                                        </div>
                                    </div>
                                </div>

                                {/* Recent Orders */}
                                <div className="lg:col-span-4">
                                    <div className={cn(glass.section, "p-5 h-full")}>
                                        <div className="flex items-center justify-between mb-4">
                                            <h3 className={glass.sectionTitle}>Recent Orders</h3>
                                            <button type="button" onClick={() => setActiveTab('orders')} className="text-[#f59e0b] text-xs font-semibold hover:underline">View All</button>
                                        </div>

                                        <div className="space-y-2.5">
                                            {orders.slice(0, 5).map((order, i) => (
                                                <div
                                                    key={order.id || i}
                                                    onClick={() => handleViewOrder(order)}
                                                    className="flex items-center gap-3 p-2.5 rounded-xl hover:bg-muted/40 transition-colors border border-transparent hover:border-border cursor-pointer"
                                                >
                                                    <div className="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-500/25 flex items-center justify-center text-[#f59e0b] font-bold text-xs shrink-0">
                                                        {order.shipping_address?.first_name?.charAt(0) || 'O'}
                                                    </div>
                                                    <div className="flex-1 min-w-0">
                                                        <p className="text-xs font-bold text-foreground truncate">
                                                            {order.shipping_address?.first_name || 'Customer'} {order.shipping_address?.last_name || ''}
                                                        </p>
                                                        <p className="text-[11px] text-muted-foreground truncate font-mono">
                                                            {order.order_number || `BY-${String(order.id || '').slice(0, 8)}`}
                                                        </p>
                                                    </div>
                                                    <div className="text-right shrink-0">
                                                        <span className={cn(
                                                            "text-xs font-bold block tabular-nums",
                                                            order.status === 'completed' ? "text-emerald-600 dark:text-emerald-400" : "text-[#f59e0b]"
                                                        )}>
                                                            KES {order.total_amount?.toLocaleString() || '0'}
                                                        </span>
                                                        <span className="text-xs text-muted-foreground capitalize">{order.status}</span>
                                                    </div>
                                                </div>
                                            ))}
                                            {orders.length === 0 && (
                                                <p className="text-xs text-muted-foreground text-center py-10">No recent orders</p>
                                            )}
                                        </div>
                                    </div>
                                </div>

                                {/* Recent Batches */}
                                <div className="lg:col-span-4">
                                    <div className={cn(glass.section, "p-5 h-full")}>
                                        <div className="flex items-center justify-between mb-4">
                                            <h3 className={glass.sectionTitle}>Latest Traceability</h3>
                                            <button type="button" onClick={() => setActiveTab('batches')} className="text-[#f59e0b] text-xs font-semibold hover:underline">View All</button>
                                        </div>

                                        <div className="space-y-2.5">
                                            {batches.slice(0, 5).map((batch, i) => (
                                                <div
                                                    key={batch.id || i}
                                                    onClick={() => handleViewBatch(batch)}
                                                    className="flex items-center gap-3 p-2.5 rounded-xl hover:bg-muted/40 transition-colors border border-transparent hover:border-border cursor-pointer"
                                                >
                                                    <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
                                                        <Database className="w-4 h-4" />
                                                    </div>
                                                    <div className="flex-1 min-w-0">
                                                        <p className="text-xs font-mono font-bold text-foreground truncate">{batch.batch_code}</p>
                                                        <p className="text-[11px] text-muted-foreground truncate">
                                                            {batch.farmer_name || 'Partner'} · {batch.honey_type || 'Raw Honey'}
                                                        </p>
                                                    </div>
                                                    <div className="text-right shrink-0">
                                                        <span className="text-xs font-bold text-[#f59e0b] tabular-nums block">
                                                            {Number(batch.quantity_kg || 0).toFixed(1)} kg
                                                        </span>
                                                        <span className="text-xs text-muted-foreground tabular-nums">
                                                            {safeFormatDate(batch.harvest_date || batch.h_date)}
                                                        </span>
                                                    </div>
                                                </div>
                                            ))}
                                            {batches.length === 0 && (
                                                <p className="text-xs text-muted-foreground text-center py-10">No recent batches</p>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Apiary Network Coverage (Split Map + Linked Directory) */}
                            <div className={cn(glass.section, "p-0 overflow-hidden")}>
                                <div className="px-5 py-4 border-b border-border flex items-center justify-between bg-muted/20">
                                    <div>
                                        <h3 className={glass.sectionTitle}>Apiary Network Coverage</h3>
                                        <p className="text-xs text-muted-foreground mt-0.5">
                                            {apiaries.length} registered production sites linked to partner accounts.
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => setActiveTab('apiaries')}
                                        className="text-xs font-semibold text-[#f59e0b] hover:underline"
                                    >
                                        Manage Apiaries →
                                    </button>
                                </div>
                                <div className="grid grid-cols-1 lg:grid-cols-12">
                                    <div className="lg:col-span-7 relative bg-muted/15 min-h-[280px] border-b lg:border-b-0 lg:border-r border-border">
                                        <div className="absolute inset-0 opacity-[0.06] bg-[radial-gradient(currentColor_1px,transparent_1px)] [background-size:20px_20px]"></div>
                                        {apiaries.length > 0 ? apiaries.slice(0, 30).map((apiary, idx) => {
                                            const left = apiary.longitude ? ((apiary.longitude - 34) / 8) * 100 : (18 + (idx * 17) % 64);
                                            const top = apiary.latitude ? ((1 - (apiary.latitude + 4) / 10)) * 100 : (22 + (idx * 23) % 56);
                                            const siteLoc = apiary.location_display || apiary.location_name || apiary.county || apiary.region || 'Kenya';
                                            return (
                                                <div
                                                    key={apiary.id || idx}
                                                    onClick={() => openFarmerForEntity(apiary)}
                                                    className="absolute group cursor-pointer"
                                                    style={{
                                                        left: `${Math.max(8, Math.min(92, left))}%`,
                                                        top: `${Math.max(12, Math.min(88, top))}%`,
                                                        transform: 'translate(-50%, -50%)'
                                                    }}
                                                >
                                                    <div className="relative z-10 w-6 h-6 bg-[#f59e0b] rounded-full border-2 border-card shadow-md flex items-center justify-center text-white font-bold text-xs group-hover:scale-125 transition-transform">
                                                        {idx + 1}
                                                    </div>
                                                    <div className="absolute top-full left-1/2 -translate-x-1/2 mt-1.5 bg-card text-foreground px-2.5 py-1.5 rounded-lg shadow-xl border border-border text-xs font-semibold whitespace-nowrap opacity-0 group-hover:opacity-100 transition-all z-50 pointer-events-none">
                                                        {apiary.name}
                                                        <span className="block text-xs text-muted-foreground font-normal">
                                                            {apiary.farmer_name || apiary.farmer?.name || 'Partner'} · {siteLoc}
                                                        </span>
                                                    </div>
                                                </div>
                                            );
                                        }) : (
                                            <div className="absolute inset-0 flex items-center justify-center text-muted-foreground text-xs font-medium">
                                                No apiaries registered yet.
                                            </div>
                                        )}
                                    </div>
                                    <div className="lg:col-span-5 max-h-[280px] overflow-y-auto custom-scrollbar divide-y divide-border/60">
                                        {apiaries.length === 0 ? (
                                            <div className="p-8 text-center text-xs text-muted-foreground">
                                                Apiary locations will populate here automatically.
                                            </div>
                                        ) : (
                                            apiaries.slice(0, 12).map((ap, idx) => {
                                                const siteHives = hives.filter((h) => String(h.apiary_id) === String(ap.id)).length || ap.hive_count || 0;
                                                return (
                                                    <div
                                                        key={ap.id || idx}
                                                        onClick={() => openFarmerForEntity(ap)}
                                                        className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-muted/30 cursor-pointer transition-colors"
                                                    >
                                                        <div className="flex items-center gap-2.5 min-w-0 pointer-events-none">
                                                            <span className="w-5 h-5 rounded-full bg-amber-500/15 text-[#f59e0b] text-xs font-bold flex items-center justify-center shrink-0">
                                                                {idx + 1}
                                                            </span>
                                                            <div className="min-w-0">
                                                                <p className="text-xs font-bold text-foreground truncate">{ap.name}</p>
                                                                <p className="text-[11px] text-muted-foreground truncate">
                                                                    {ap.farmer_name || ap.farmer?.name || farmerNameById[ap.farmer_id] || 'Partner'} ·{' '}
                                                                    {ap.location_display || ap.location_name || ap.county || 'Location set'}
                                                                </p>
                                                            </div>
                                                        </div>
                                                        <Badge variant="outline" className="text-xs font-semibold shrink-0 tabular-nums">
                                                            {siteHives} hives
                                                        </Badge>
                                                    </div>
                                                );
                                            })
                                        )}
                                    </div>
                                </div>
                            </div>

                            </>)}
                        </TabsContent>

                        {/* --- ORDERS TAB --- */}
                        <TabsContent value="orders" className="space-y-5">
                            {activeTab === 'orders' && (<>
                            <PageHeader
                                icon={Package}
                                label="Store Management"
                                title="Orders & Transactions"
                                subtitle="View and manage customer orders, payment states, and fulfillment."
                                actions={
                                    <button type="button" onClick={loadAllData} className={glass.btnSecondary}>
                                        <RefreshCw className="w-3.5 h-3.5" /> Refresh
                                    </button>
                                }
                            />

                            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                                <GlassStatCard label="Total Orders" value={orders.length} icon={ShoppingBag} color="text-[#f59e0b]" />
                                <GlassStatCard
                                    label="Pending / Processing"
                                    value={orders.filter((o) => ['pending', 'processing'].includes(String(o.status || 'pending').toLowerCase())).length}
                                    icon={Clock}
                                    color="text-amber-500"
                                    index={1}
                                />
                                <GlassStatCard
                                    label="Completed"
                                    value={orders.filter((o) => String(o.status || '').toLowerCase() === 'completed').length}
                                    icon={CheckCircle2}
                                    color="text-emerald-500"
                                    index={2}
                                />
                                <GlassStatCard
                                    label="Order Value (KES)"
                                    value={orders.reduce((s, o) => s + (Number(o.total_amount ?? o.total_kes ?? 0) || 0), 0).toLocaleString()}
                                    icon={CreditCard}
                                    color="text-sky-500"
                                    index={3}
                                />
                            </div>

                            <div className={cn(glass.filterBar, "flex-col sm:flex-row sm:items-center justify-between")}>
                                <div className="relative w-full sm:max-w-xs">
                                    <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                                    <Input
                                        value={orderSearch}
                                        onChange={(e) => setOrderSearch(e.target.value)}
                                        placeholder="Search order #, customer, email..."
                                        className="h-9 pl-9 text-xs rounded-lg bg-background border-border"
                                    />
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                    {['all', 'pending', 'processing', 'shipped', 'completed', 'cancelled'].map((st) => (
                                        <button
                                            key={st}
                                            type="button"
                                            onClick={() => setOrderStatusFilter(st)}
                                            className={cn(
                                                "px-2.5 py-1.5 rounded-lg text-xs font-semibold capitalize transition-all border",
                                                orderStatusFilter === st
                                                    ? "bg-amber-500/15 border-amber-500/40 text-foreground"
                                                    : "bg-background border-border text-muted-foreground hover:text-foreground hover:bg-muted/60"
                                            )}
                                        >
                                            {st}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div className={cn(glass.table)}>
                                <div className="overflow-x-auto">
                                    <Table>
                                        <TableHeader>
                                            <TableRow className="border-b border-border bg-muted/40 hover:bg-muted/40">
                                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Order #</TableHead>
                                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Customer</TableHead>
                                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right">Items</TableHead>
                                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right">Total (KES)</TableHead>
                                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Status</TableHead>
                                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Date</TableHead>
                                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right">Actions</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {(() => {
                                                const q = orderSearch.trim().toLowerCase();
                                                const filteredOrders = orders.filter((order) => {
                                                    if (orderStatusFilter !== 'all' && String(order.status || 'pending').toLowerCase() !== orderStatusFilter) return false;
                                                    if (!q) return true;
                                                    return [
                                                        order.order_number,
                                                        order.id,
                                                        order.shipping_address?.first_name,
                                                        order.shipping_address?.last_name,
                                                        order.customer_email,
                                                        order.shipping_address?.email,
                                                    ].filter(Boolean).join(' ').toLowerCase().includes(q);
                                                });
                                                if (filteredOrders.length === 0) {
                                                    return (
                                                        <TableRow>
                                                            <TableCell colSpan={7} className="text-center py-16 text-xs text-muted-foreground">
                                                                No orders match your filter.
                                                            </TableCell>
                                                        </TableRow>
                                                    );
                                                }
                                                return filteredOrders.map((order) => (
                                                    <TableRow key={order.id} className="hover:bg-muted/20 transition-colors border-b border-border/60 last:border-0">
                                                        <TableCell className="px-4 py-3 font-mono font-bold text-xs text-[#f59e0b]">
                                                            {order.order_number || `BY-${String(order.id || '').slice(0, 8)}`}
                                                        </TableCell>
                                                        <TableCell className="px-4 py-3">
                                                            <div className="font-semibold text-xs text-foreground">
                                                                {order.shipping_address?.first_name || 'Customer'} {order.shipping_address?.last_name || ''}
                                                            </div>
                                                            <div className="text-[11px] text-muted-foreground">
                                                                {order.customer_email || order.shipping_address?.email || '—'}
                                                            </div>
                                                        </TableCell>
                                                        <TableCell className="px-4 py-3 text-right text-xs font-medium tabular-nums">
                                                            {order.items?.length || 0}
                                                        </TableCell>
                                                        <TableCell className="px-4 py-3 text-right text-xs font-bold tabular-nums">
                                                            {Number(order.total_amount ?? order.total_kes ?? 0).toLocaleString()}
                                                        </TableCell>
                                                        <TableCell className="px-4 py-3">
                                                            <Select
                                                                defaultValue={order.status}
                                                                onValueChange={(value) => handleUpdateOrderStatus(order.id, value)}
                                                            >
                                                                <SelectTrigger className="w-[130px] h-8 text-xs font-semibold rounded-lg bg-background border-border">
                                                                    <SelectValue />
                                                                </SelectTrigger>
                                                                <SelectContent className="rounded-xl border-border">
                                                                    <SelectItem value="pending" className="text-xs">Pending</SelectItem>
                                                                    <SelectItem value="processing" className="text-xs">Processing</SelectItem>
                                                                    <SelectItem value="shipped" className="text-xs">Shipped</SelectItem>
                                                                    <SelectItem value="completed" className="text-xs">Completed</SelectItem>
                                                                    <SelectItem value="cancelled" className="text-xs">Cancelled</SelectItem>
                                                                </SelectContent>
                                                            </Select>
                                                        </TableCell>
                                                        <TableCell className="px-4 py-3 text-xs text-muted-foreground tabular-nums">
                                                            {safeFormatDate(order.created_at)}
                                                        </TableCell>
                                                        <TableCell className="px-4 py-3 text-right">
                                                            <div className="flex justify-end gap-1.5">
                                                                <Button size="icon" variant="outline" className="rounded-lg w-8 h-8 border-border hover:bg-amber-500/10 hover:text-[#f59e0b]" onClick={() => handleViewOrder(order)} title="Inspect Order">
                                                                    <Eye className="h-3.5 w-3.5" />
                                                                </Button>
                                                                <Button size="icon" variant="outline" className="rounded-lg w-8 h-8 border-border text-destructive hover:bg-destructive/10" onClick={() => handleDeleteOrder(order.id)} title="Delete Order">
                                                                    <Trash2 className="h-3.5 w-3.5" />
                                                                </Button>
                                                            </div>
                                                        </TableCell>
                                                    </TableRow>
                                                ));
                                            })()}
                                        </TableBody>
                                    </Table>
                                </div>
                            </div>

                            {/* Order Details Dialog */}
                            <Dialog open={isOrderDetailsOpen} onOpenChange={setIsOrderDetailsOpen}>
                                <DialogContent className="rounded-2xl border border-border bg-card shadow-2xl sm:max-w-2xl">
                                    <DialogHeader>
                                        <DialogTitle className="text-xl font-bold flex gap-2 items-center">
                                            <Package className="w-6 h-6 text-primary" /> Order Details
                                        </DialogTitle>
                                        <DialogDescription>Order details and items.</DialogDescription>
                                    </DialogHeader>
                                    {selectedOrder && (
                                        <div className="space-y-6">
                                            <div className="grid grid-cols-2 gap-4 text-sm">
                                                <div className="space-y-1">
                                                    <p className="text-xs font-bold text-muted-foreground">Order ID</p>
                                                    <p className="font-mono font-bold">{selectedOrder.order_number || selectedOrder.id}</p>
                                                </div>
                                                <div className="space-y-1">
                                                    <p className="text-xs font-bold text-muted-foreground">Status</p>
                                                    <Badge variant="outline">{selectedOrder.status}</Badge>
                                                </div>
                                                <div className="space-y-1">
                                                    <p className="text-xs font-bold text-muted-foreground">Customer</p>
                                                    <p className="font-bold">{selectedOrder.shipping_address?.first_name} {selectedOrder.shipping_address?.last_name}</p>
                                                    <p className="text-muted-foreground">{selectedOrder.customer_email}</p>
                                                    <p className="text-muted-foreground">{selectedOrder.shipping_address?.phone}</p>
                                                </div>
                                                <div className="space-y-1">
                                                    <p className="text-xs font-bold text-muted-foreground">Shipping Address</p>
                                                    <p className="whitespace-pre-wrap">{selectedOrder.shipping_address?.address}, {selectedOrder.shipping_address?.city}</p>
                                                    <p>{selectedOrder.shipping_address?.postal_code}, {selectedOrder.shipping_address?.country}</p>
                                                </div>
                                            </div>

                                            <div className="border-t border-border/10 pt-4">
                                                <p className="text-xs font-bold text-muted-foreground mb-3">Items Manifest</p>
                                                <div className="space-y-2">
                                                    {selectedOrder.items?.map((item: any, i: number) => (
                                                        <div key={i} className="flex justify-between items-center bg-muted/30 p-2 rounded-lg">
                                                            <div className="flex gap-3 items-center">
                                                                <div className="w-8 h-8 rounded bg-background flex items-center justify-center text-xs font-bold border border-border/20">
                                                                    {item.quantity}x
                                                                </div>
                                                                <span className="font-medium text-sm">{item.product_name || 'Product'}</span>
                                                            </div>
                                                            <span className="font-mono font-bold text-sm">KES {item.price_at_purchase?.toLocaleString()}</span>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>

                                            <div className="border-t border-border/10 pt-4 flex justify-between items-end">
                                                <div className="text-xs text-muted-foreground">
                                                    <p>Placed on: {new Date(selectedOrder.created_at).toLocaleString()}</p>
                                                    <p>Payment Method: {selectedOrder.payment_method || 'Stripe'}</p>
                                                </div>
                                                <div className="text-right">
                                                    <p className="text-xs font-bold text-muted-foreground">Total Value</p>
                                                    <p className="text-xl font-bold text-primary">KES {selectedOrder.total_amount?.toLocaleString()}</p>
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                </DialogContent>
                            </Dialog>
                            </>)}
                        </TabsContent>

                        {/* --- PRODUCTS TAB --- */}
                        <TabsContent value="products" className="space-y-6">
                            {activeTab === 'products' && (<>
                            <PageHeader
                                icon={ShoppingBag}
                                label="Product Catalog"
                                title="Shop Inventory"
                                subtitle="Manage honey varieties and apiary products for the online store."
                                actions={
                                    <Button onClick={() => { setEditingProduct(null); setIsProductModalOpen(true); }} className={glass.btnPrimary}>
                                        <Plus className="mr-2 h-4 w-4" /> Add Product
                                    </Button>
                                }
                            />

                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                                {products.map((product) => {
                                    const selectedSize = productVariantSizes[product.id] || product.variants?.[0]?.size;
                                    const selectedVariant = product.variants?.find(v => v.size === selectedSize) || product.variants?.[0];

                                    return (
                                        <div key={product.id} className={cn(glass.card, "group relative overflow-hidden transition-all duration-300 hover:-translate-y-1 p-5 border border-transparent hover:border-amber-500/40")}>
                                            <div className="aspect-square rounded-2xl overflow-hidden bg-muted mb-5 relative">
                                                {product.images?.[0] ? (
                                                    <img src={product.images[0]} alt={product.name} className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500" />
                                                ) : (
                                                    <div className="w-full h-full grid place-items-center text-muted-foreground/30"><ShoppingBag className="w-12 h-12" /></div>
                                                )}
                                                <div className="absolute top-3 right-3">
                                                    <Badge className="bg-background/80 backdrop-blur-md text-foreground border-none px-3 py-1 text-xs font-bold">{product.category}</Badge>
                                                </div>
                                            </div>
                                            <div className="space-y-3">
                                                <div className="flex justify-between items-start gap-2">
                                                    <h3 className="font-bold text-xl leading-none tracking-tight">{product.name}</h3>
                                                </div>
                                                <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed h-8">{product.description}</p>

                                                {/* Variant Selector */}
                                                {product.variants && product.variants.length > 1 && (
                                                    <div className="pt-1">
                                                        <Select
                                                            value={selectedSize}
                                                            onValueChange={(val) => setProductVariantSizes(prev => ({ ...prev, [product.id]: val }))}
                                                        >
                                                            <SelectTrigger className="w-full h-8 text-xs font-bold rounded-lg bg-muted/30 border-none">
                                                                <SelectValue placeholder="Select Size" />
                                                            </SelectTrigger>
                                                            <SelectContent className="rounded-xl border border-border shadow-lg">
                                                                {product.variants.map(v => (
                                                                    <SelectItem key={v.id} value={v.size} className="text-xs font-bold">
                                                                        {v.size} {v.batch_code ? `(${v.batch_code})` : ''}
                                                                    </SelectItem>
                                                                ))}
                                                            </SelectContent>
                                                        </Select>
                                                    </div>
                                                )}

                                                <div className="flex justify-between items-end pt-2">
                                                    <div>
                                                        <p className="text-xs font-bold tracking-tighter text-muted-foreground mb-1">Price</p>
                                                        <span className="text-xl font-bold text-primary">KES {selectedVariant?.price_kes?.toLocaleString() || 0}</span>
                                                    </div>
                                                    <div className="flex gap-1">
                                                        <Button size="icon" variant="outline" onClick={() => handleEditProduct(product)} className="rounded-xl w-9 h-9 border-border/50 hover:bg-primary/10 hover:text-primary"><Edit className="h-4 w-4" /></Button>
                                                        <Button size="icon" variant="outline" className="rounded-xl w-9 h-9 border-border/50 text-destructive hover:text-destructive hover:bg-destructive/10" onClick={() => handleDeleteProduct(product.id)}><Trash2 className="h-4 w-4" /></Button>
                                                    </div>
                                                </div>
                                                <div className="flex items-center gap-2 pt-2 text-xs font-bold text-muted-foreground border-t border-border/50 mt-2">
                                                    <Database className="w-3 h-3" />
                                                    <span>Stock: {selectedVariant?.stock_quantity || 0} units</span>
                                                    {selectedSize && <Badge variant="outline" className="ml-auto text-[11px] h-4 py-0 leading-none">{selectedSize}</Badge>}
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>

                            {/* Product Dialog */}
                            <Dialog open={isProductModalOpen} onOpenChange={setIsProductModalOpen}>
                                <DialogContent className="rounded-2xl border border-border bg-card shadow-2xl sm:max-w-md">
                                    <DialogHeader>
                                        <DialogTitle className="text-xl font-extrabold font-display tracking-tight text-foreground">{editingProduct ? 'Edit Product' : 'Add Product'}</DialogTitle>
                                        <DialogDescription>Fill in the product details below.</DialogDescription>
                                    </DialogHeader>
                                    <div className="grid gap-5 py-4">
                                        <div className="space-y-2">
                                            <Label htmlFor="product-name" className=" text-xs font-bold ml-1">Product Name</Label>
                                            <Input
                                                id="product-name"
                                                name="product-name"
                                                placeholder="Product name"
                                                value={productForm.name}
                                                onChange={e => setProductForm({ ...productForm, name: e.target.value })}
                                                className="rounded-xl h-12 bg-muted/50 border-border/50"
                                            />
                                        </div>
                                        <div className="space-y-2">
                                            <Label htmlFor="product-description" className=" text-xs font-bold ml-1">Description</Label>
                                            <Textarea
                                                id="product-description"
                                                name="product-description"
                                                placeholder="Describe the sensory profile..."
                                                value={productForm.description}
                                                onChange={e => setProductForm({ ...productForm, description: e.target.value })}
                                                className="rounded-xl min-h-[100px] bg-muted/50 border-border/50"
                                            />
                                        </div>
                                        <div className="grid grid-cols-2 gap-4">
                                            <div className="space-y-2">
                                                <Label htmlFor="product-category" className=" text-xs font-bold ml-1">Category</Label>
                                                <Input
                                                    id="product-category"
                                                    name="product-category"
                                                    value={productForm.category}
                                                    onChange={e => setProductForm({ ...productForm, category: e.target.value })}
                                                    className="rounded-xl h-11 bg-muted/50 border-border/50"
                                                />
                                            </div>
                                            <div className="space-y-2">
                                                <Label htmlFor="product-price" className=" text-xs font-bold ml-1">Price (KES)</Label>
                                                <Input
                                                    id="product-price"
                                                    name="product-price"
                                                    type="number"
                                                    value={productForm.price_kes}
                                                    onChange={e => setProductForm({ ...productForm, price_kes: parseFloat(e.target.value) })}
                                                    className="rounded-xl h-11 bg-muted/50 border-border/50"
                                                />
                                            </div>
                                        </div>
                                        <div className="grid grid-cols-2 gap-4">
                                            <div className="space-y-2">
                                                <Label htmlFor="product-stock" className=" text-xs font-bold ml-1">Stock Quantity</Label>
                                                <Input
                                                    id="product-stock"
                                                    name="product-stock"
                                                    type="number"
                                                    value={productForm.stock_quantity}
                                                    onChange={e => setProductForm({ ...productForm, stock_quantity: parseInt(e.target.value) })}
                                                    className="rounded-xl h-11 bg-muted/50 border-border/50"
                                                />
                                            </div>
                                            <div className="space-y-2">
                                                <Label htmlFor="product-images" className=" text-xs font-bold ml-1">Image URL</Label>
                                                <Input
                                                    id="product-images"
                                                    name="product-images"
                                                    value={productForm.images}
                                                    onChange={e => setProductForm({ ...productForm, images: e.target.value })}
                                                    placeholder="https://..."
                                                    className="rounded-xl h-11 bg-muted/50 border-border/50 font-mono text-xs"
                                                />
                                            </div>
                                        </div>
                                    </div>
                                    <DialogFooter className="gap-2 sm:gap-0">
                                        <Button variant="ghost" onClick={() => setIsProductModalOpen(false)} className="rounded-xl font-bold">Cancel</Button>
                                        <Button onClick={handleCreateProduct} className={cn(glass.btnPrimary, "px-6")}>{editingProduct ? 'Save changes' : 'Add product'}</Button>
                                    </DialogFooter>
                                </DialogContent>
                            </Dialog>

                            {/* Stock Movements Section */}
                            <div className="flex justify-between items-center mt-12 mb-6 px-2">
                                <div>
                                    <h3 className={glass.sectionTitle}>Stock Movements</h3>
                                    <p className="text-xs text-muted-foreground mt-1">Track inventory additions, removals, and adjustments.</p>
                                </div>
                                <div className="flex gap-2 items-center">
                                    <Badge className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 px-3 py-1 rounded-lg font-semibold text-xs">
                                        {stockMovements.length} RECORDS
                                    </Badge>
                                    <Button onClick={() => setIsStockModalOpen(true)} size="sm" className={cn(glass.btnSecondary, "h-8 px-4")}>
                                        <Plus className="w-3 h-3 mr-1" /> New Movement
                                    </Button>
                                </div>
                            </div>

                            <div className={cn(glass.section, "p-0 overflow-hidden")}>
                                <div className="overflow-x-auto">
                                    <Table>
                                        <TableHeader>
                                            <TableRow className="bg-amber-500/[0.07] dark:bg-amber-500/10 border-b border-border/80">
                                                <TableHead className="py-3 px-4 font-bold text-[11px] tracking-wider uppercase text-muted-foreground">Product</TableHead>
                                                <TableHead className="py-3 px-4 font-bold text-[11px] tracking-wider uppercase text-muted-foreground">Type</TableHead>
                                                <TableHead className="py-3 px-4 font-bold text-[11px] tracking-wider uppercase text-muted-foreground text-right">Quantity</TableHead>
                                                <TableHead className="py-3 px-4 font-bold text-[11px] tracking-wider uppercase text-muted-foreground">Reason</TableHead>
                                                <TableHead className="py-3 px-4 font-bold text-[11px] tracking-wider uppercase text-muted-foreground">Date</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {stockMovements.length === 0 ? (
                                                <TableRow><TableCell colSpan={5} className="text-center h-32 text-muted-foreground font-medium">No stock movements recorded yet.</TableCell></TableRow>
                                            ) : (
                                                stockMovements.map((mov) => (
                                                    <TableRow key={mov.id} className="hover:bg-muted/20 transition-colors border-border/10">
                                                        <TableCell className="px-6 font-semibold">{mov.products?.name || 'Unknown Product'}</TableCell>
                                                        <TableCell className="px-6">
                                                            <Badge variant="outline" className={mov.type === 'addition' ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30' : 'bg-destructive/10 text-destructive border-destructive/30'}>
                                                                {mov.type === 'addition' ? <TrendingUp className="w-3 h-3 mr-1" /> : <AlertTriangle className="w-3 h-3 mr-1" />}
                                                                {mov.type}
                                                            </Badge>
                                                        </TableCell>
                                                        <TableCell className="px-6 text-right font-bold">{mov.type === 'addition' ? '+' : '-'}{mov.quantity}</TableCell>
                                                        <TableCell className="px-6 text-sm text-muted-foreground">{mov.reason || 'N/A'}</TableCell>
                                                        <TableCell className="px-6 text-xs font-mono">{new Date(mov.created_at).toLocaleDateString()}</TableCell>
                                                    </TableRow>
                                                ))
                                            )}
                                        </TableBody>
                                    </Table>
                                </div>
                            </div>

                            {/* Stock Movement Dialog */}
                            <Dialog open={isStockModalOpen} onOpenChange={setIsStockModalOpen}>
                                <DialogContent className="rounded-2xl border border-border bg-card shadow-2xl sm:max-w-md">
                                    <DialogHeader>
                                        <DialogTitle className="text-xl font-extrabold font-display tracking-tight text-foreground text-foreground">Record Movement</DialogTitle>
                                        <DialogDescription>Register an addition or removal from product inventory.</DialogDescription>
                                    </DialogHeader>
                                    <div className="grid gap-5 py-4">
                                        <div className="space-y-2">
                                            <Label htmlFor="stock-product" className=" text-xs font-bold ml-1">Product</Label>
                                            <Select value={stockForm.product_id} onValueChange={(val) => setStockForm({ ...stockForm, product_id: val })}>
                                                <SelectTrigger id="stock-product" className="rounded-xl h-12 bg-muted/50 border-border/50">
                                                    <SelectValue placeholder="Select Product" />
                                                </SelectTrigger>
                                                <SelectContent className="rounded-xl">
                                                    {products.map(p => (
                                                        <SelectItem key={p.id} value={p.id} className="font-bold">{p.name}</SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </div>
                                        <div className="grid grid-cols-2 gap-4">
                                            <div className="space-y-2">
                                                <Label htmlFor="stock-type" className=" text-xs font-bold ml-1">Movement Type</Label>
                                                <Select value={stockForm.type} onValueChange={(val) => setStockForm({ ...stockForm, type: val })}>
                                                    <SelectTrigger id="stock-type" className="rounded-xl h-12 bg-muted/50 border-border/50">
                                                        <SelectValue />
                                                    </SelectTrigger>
                                                    <SelectContent className="rounded-xl">
                                                        <SelectItem value="addition" className="font-bold">ADDITION (+)</SelectItem>
                                                        <SelectItem value="removal" className="font-bold">REMOVAL (-)</SelectItem>
                                                    </SelectContent>
                                                </Select>
                                            </div>
                                            <div className="space-y-2">
                                                <Label htmlFor="stock-quantity" className=" text-xs font-bold ml-1">Quantity</Label>
                                                <Input
                                                    id="stock-quantity"
                                                    name="stock-quantity"
                                                    type="number"
                                                    value={stockForm.quantity}
                                                    onChange={e => setStockForm({ ...stockForm, quantity: parseInt(e.target.value) || 0 })}
                                                    className="rounded-xl h-12 bg-muted/50 border-border/50"
                                                />
                                            </div>
                                        </div>
                                        <div className="space-y-2">
                                            <Label htmlFor="stock-reason" className=" text-xs font-bold ml-1">Reason</Label>
                                            <Input
                                                id="stock-reason"
                                                name="stock-reason"
                                                placeholder="e.g. New harvest arrival"
                                                value={stockForm.reason}
                                                onChange={e => setStockForm({ ...stockForm, reason: e.target.value })}
                                                className="rounded-xl h-12 bg-muted/50 border-border/50"
                                            />
                                        </div>
                                    </div>
                                    <DialogFooter>
                                        <Button onClick={handleCreateStockMovement} className={cn(glass.btnPrimary, "w-full h-10")}>
                                            Record Movement
                                        </Button>
                                    </DialogFooter>
                                </DialogContent>
                            </Dialog>
                            </>)}
                        </TabsContent>

                        {/* --- BATCHES TAB --- */}
                        <TabsContent value="batches" className="space-y-5">
                            {activeTab === 'batches' && (<>
                            {(() => {
                                const q = batchSearch.trim().toLowerCase();
                                const selectedFarmerObj = batchFarmerFilter !== 'all'
                                    ? linkedFarmerDirectory.find((b) => b.id === batchFarmerFilter)
                                    : null;
                                const scopedBatches = batches.filter((batch) => {
                                    if (batchYearFilter !== 'all' && String(batch.harvest_year || '') !== batchYearFilter) return false;
                                    if (selectedFarmerObj && !selectedFarmerObj.batches.some((fb) => (fb.id && fb.id === batch.id) || (fb.batch_code && fb.batch_code === batch.batch_code))) {
                                        return false;
                                    }
                                    if (!q) return true;
                                    return [
                                        batch.batch_code,
                                        batch.honey_type,
                                        batch.farmer_name,
                                        batch.farmer_email,
                                        batch.hive_code,
                                        batch.apiary_name,
                                        batch.location_county,
                                        batch.location_name,
                                    ].filter(Boolean).join(' ').toLowerCase().includes(q);
                                });
                                const scopedVolumeKg = scopedBatches.reduce((s, b) => s + (Number(b.quantity_kg) || 0), 0);
                                const scopedVerified = scopedBatches.filter((b) => String(b.status || '').toLowerCase() === 'verified' || Boolean(b.block_hash)).length;
                                const scopedProducers = new Set(scopedBatches.map((b) => b.farmer_email || b.farmer_name).filter(Boolean)).size;

                                return (
                                    <>
                            <PageHeader
                                icon={Database}
                                label="Traceability Ledger"
                                title={selectedFarmerObj ? `${selectedFarmerObj.name}'s Honey Batches` : "Customer Honey Batches"}
                                subtitle={
                                    selectedFarmerObj
                                        ? `Showing strictly ${selectedFarmerObj.name}'s own batches (${scopedBatches.length}) and yield (${scopedVolumeKg.toFixed(1)} kg).`
                                        : "Grouped per customer so each producer's own batches and volume stay isolated. Click any customer row to inspect their batches."
                                }
                                actions={
                                    <Button onClick={() => setIsBatchModalOpen(true)} className={glass.btnPrimary}>
                                        <Plus className="mr-1.5 h-4 w-4" /> Add Batch
                                    </Button>
                                }
                            />

                            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                                <GlassStatCard
                                    label={selectedFarmerObj ? "Customer Batches" : "Matched Batches"}
                                    value={scopedBatches.length}
                                    icon={Database}
                                    color="text-[#f59e0b]"
                                />
                                <GlassStatCard
                                    label={selectedFarmerObj ? "Customer Volume" : "Matched Volume"}
                                    value={`${scopedVolumeKg.toFixed(1)} kg`}
                                    icon={Package}
                                    color="text-emerald-500"
                                    index={1}
                                />
                                <GlassStatCard
                                    label="Verified Batches"
                                    value={scopedVerified}
                                    icon={CheckCircle2}
                                    color="text-sky-500"
                                    index={2}
                                />
                                <GlassStatCard
                                    label={selectedFarmerObj ? "Selected Customer" : "Customers w/ Batches"}
                                    value={selectedFarmerObj ? 1 : scopedProducers}
                                    icon={Users}
                                    color="text-amber-500"
                                    index={3}
                                />
                            </div>
                                    </>
                                );
                            })()}

                            <div className={cn(glass.filterBar, "flex-col sm:flex-row sm:items-center justify-between")}>
                                <div className="relative w-full sm:max-w-xs">
                                    <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                                    <Input
                                        value={batchSearch}
                                        onChange={(e) => setBatchSearch(e.target.value)}
                                        placeholder="Search batch code, hive, honey type..."
                                        className="h-9 pl-9 text-xs rounded-lg bg-background border-border"
                                    />
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                    <Select value={batchFarmerFilter} onValueChange={setBatchFarmerFilter}>
                                        <SelectTrigger className="w-[180px] h-9 rounded-lg text-xs bg-background border-border">
                                            <SelectValue placeholder="All Partners" />
                                        </SelectTrigger>
                                        <SelectContent className="rounded-xl border-border">
                                            <SelectItem value="all" className="text-xs">All Partners</SelectItem>
                                            {linkedFarmerDirectory.map((b) => (
                                                <SelectItem key={b.id} value={b.id} className="text-xs">
                                                    {b.name} ({b.batches.length})
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                    <Select value={batchYearFilter} onValueChange={setBatchYearFilter}>
                                        <SelectTrigger className="w-[120px] h-9 rounded-lg text-xs bg-background border-border">
                                            <SelectValue placeholder="All Years" />
                                        </SelectTrigger>
                                        <SelectContent className="rounded-xl border-border">
                                            <SelectItem value="all" className="text-xs">All Years</SelectItem>
                                            {(availableBatchYears.length > 0 ? availableBatchYears : ['2026', '2025', '2024', '2023']).map((yr) => (
                                                <SelectItem key={yr} value={yr} className="text-xs">{yr}</SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                            </div>

                            <div className={cn(glass.table)}>
                                <div className="overflow-x-auto">
                                    <Table>
                                        <TableHeader>
                                            <TableRow className="border-b border-border bg-muted/40 hover:bg-muted/40">
                                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Farmer</TableHead>
                                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Occupation &amp; Origin</TableHead>
                                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right">Batches</TableHead>
                                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right">Harvests</TableHead>
                                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right">Total Volume</TableHead>
                                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right">Latest Batch</TableHead>
                                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right">View</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {(() => {
                                                const q = batchSearch.trim().toLowerCase();
                                                const selectedFarmerObj = batchFarmerFilter !== 'all'
                                                    ? linkedFarmerDirectory.find((b) => b.id === batchFarmerFilter)
                                                    : null;
                                                const filteredBatches = batches.filter((batch) => {
                                                    if (batchYearFilter !== 'all' && String(batch.harvest_year || '') !== batchYearFilter) return false;
                                                    if (selectedFarmerObj && !selectedFarmerObj.batches.some((fb) => (fb.id && fb.id === batch.id) || (fb.batch_code && fb.batch_code === batch.batch_code))) {
                                                        return false;
                                                    }
                                                    if (!q) return true;
                                                    return [
                                                        batch.batch_code,
                                                        batch.honey_type,
                                                        batch.farmer_name,
                                                        batch.farmer_email,
                                                        batch.hive_code,
                                                        batch.apiary_name,
                                                        batch.location_county,
                                                        batch.location_name,
                                                    ].filter(Boolean).join(' ').toLowerCase().includes(q);
                                                });
                                                if (filteredBatches.length === 0) {
                                                    return (
                                                        <TableRow>
                                                            <TableCell colSpan={7} className="text-center py-16 text-xs text-muted-foreground">
                                                                No honey batches match your filter.
                                                            </TableCell>
                                                        </TableRow>
                                                    );
                                                }
                                                const groupMap = new Map<string, {
                                                    key: string;
                                                    farmerName: string;
                                                    farmerEmail: string;
                                                    farmer: LinkedFarmerBundle | null;
                                                    batches: any[];
                                                    harvests: any[];
                                                    totalKg: number;
                                                    verifiedCount: number;
                                                    latestDate: string;
                                                }>();
                                                filteredBatches.forEach((batch) => {
                                                    const linkedPartner = findLinkedFarmerForEntity(batch, linkedFarmerDirectory);
                                                    const partnerLabel = linkedPartner?.name || batch.farmer_name || batch.beekeeper_name || 'Unassigned';
                                                    const key = linkedPartner?.id || `name:${partnerLabel.toLowerCase()}`;
                                                    const existing = groupMap.get(key);
                                                    const qty = Number(batch.quantity_kg || 0) || 0;
                                                    const isVerified = Boolean(batch.block_hash) || String(batch.status || '').toLowerCase() === 'verified';
                                                    const bDate = String(batch.harvest_date || batch.h_date || '');
                                                    if (existing) {
                                                        existing.batches.push(batch);
                                                        existing.totalKg += qty;
                                                        if (isVerified) existing.verifiedCount += 1;
                                                        if (bDate && bDate > existing.latestDate) existing.latestDate = bDate;
                                                    } else {
                                                        groupMap.set(key, {
                                                            key,
                                                            farmerName: partnerLabel,
                                                            farmerEmail: linkedPartner?.email || batch.farmer_email || '',
                                                            farmer: linkedPartner,
                                                            batches: [batch],
                                                            harvests: linkedPartner?.harvests || [],
                                                            totalKg: qty,
                                                            verifiedCount: isVerified ? 1 : 0,
                                                            latestDate: bDate,
                                                        });
                                                    }
                                                });
                                                const groupedFarmers = Array.from(groupMap.values()).sort((a, b) => b.totalKg - a.totalKg || b.batches.length - a.batches.length);
                                                return groupedFarmers.map((grp) => {
                                                    const initials = grp.farmerName.split(/\s+/).map((p) => p[0]).join('').slice(0, 2).toUpperCase();
                                                    const openSplit = () => setFarmerSplitTarget({
                                                        farmerName: grp.farmerName,
                                                        farmerEmail: grp.farmerEmail,
                                                        farmer: grp.farmer,
                                                        harvests: grp.harvests,
                                                        batches: grp.batches,
                                                    });
                                                    return (
                                                        <TableRow
                                                            key={grp.key}
                                                            onClick={openSplit}
                                                            className="hover:bg-[#1B9157]/[0.05] transition-colors border-b border-border/60 last:border-0 cursor-pointer group"
                                                        >
                                                            <TableCell className="px-4 py-3">
                                                                <div className="flex items-center gap-3">
                                                                    <div className="w-9 h-9 rounded-xl bg-amber-500/12 border border-amber-500/30 text-amber-700 dark:text-amber-300 flex items-center justify-center text-xs font-extrabold shrink-0">
                                                                        {initials || 'F'}
                                                                    </div>
                                                                    <div className="min-w-0">
                                                                        <div className="text-xs font-bold text-foreground group-hover:text-[#1B9157] transition-colors truncate">
                                                                            {grp.farmerName}
                                                                        </div>
                                                                        {grp.farmerEmail && (
                                                                            <div className="text-[11px] text-muted-foreground truncate max-w-[200px]">
                                                                                {grp.farmerEmail}
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                </div>
                                                            </TableCell>
                                                            <TableCell className="px-4 py-3">
                                                                <Badge variant="outline" className="text-xs font-semibold border-[#1B9157]/30 bg-[#1B9157]/10 text-[#1B9157] dark:text-emerald-300">
                                                                    {grp.farmer?.occupationLabel || 'Partner'}
                                                                </Badge>
                                                                <div className="text-[11px] text-muted-foreground mt-1 truncate max-w-[180px]">
                                                                    {grp.farmer?.locationDisplay || grp.batches[0]?.location_county || grp.batches[0]?.apiary_name || '—'}
                                                                </div>
                                                            </TableCell>
                                                            <TableCell className="px-4 py-3 text-right font-mono tabular-nums">
                                                                <div className="text-xs font-bold text-amber-600 dark:text-amber-400">
                                                                    {grp.batches.length} {grp.batches.length === 1 ? 'batch' : 'batches'}
                                                                </div>
                                                                <div className="text-xs font-sans text-muted-foreground">
                                                                    {grp.verifiedCount} verified
                                                                </div>
                                                            </TableCell>
                                                            <TableCell className="px-4 py-3 text-right font-mono tabular-nums">
                                                                <span className="text-xs font-semibold text-foreground">
                                                                    {grp.harvests.length}
                                                                </span>
                                                            </TableCell>
                                                            <TableCell className="px-4 py-3 text-right font-mono tabular-nums">
                                                                <span className="text-xs font-extrabold text-[#1B9157] dark:text-emerald-400">
                                                                    {grp.totalKg.toFixed(1)} kg
                                                                </span>
                                                            </TableCell>
                                                            <TableCell className="px-4 py-3 text-right font-mono text-xs text-muted-foreground tabular-nums whitespace-nowrap">
                                                                {safeFormatDate(grp.latestDate)}
                                                            </TableCell>
                                                            <TableCell className="px-4 py-3 text-right">
                                                                <Button
                                                                    type="button"
                                                                    size="sm"
                                                                    variant="outline"
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        openSplit();
                                                                    }}
                                                                    className="h-7 px-2.5 text-[11px] font-semibold rounded-lg border-[#1B9157]/30 text-[#1B9157] hover:bg-[#1B9157] hover:text-white gap-1"
                                                                >
                                                                    <span>Harvests &amp; Batches</span>
                                                                    <ChevronRight className="w-3.5 h-3.5" />
                                                                </Button>
                                                            </TableCell>
                                                        </TableRow>
                                                    );
                                                });
                                            })()}
                                        </TableBody>
                                    </Table>
                                </div>
                            </div>

                            {/* Batch Creation Dialog */}
                            <Dialog open={isBatchModalOpen} onOpenChange={setIsBatchModalOpen}>
                                <DialogContent className="rounded-2xl border border-border bg-card shadow-2xl max-w-2xl max-h-[90vh] overflow-y-auto">
                                    <DialogHeader>
                                        <DialogTitle className="text-2xl font-bold">New History Entry</DialogTitle>
                                        <DialogDescription>Enter the details for this honey batch record.</DialogDescription>
                                    </DialogHeader>
                                    <div className="grid gap-6 py-4">
                                        {/* Basic Info */}
                                        <div className="space-y-4">
                                            <h4 className="font-bold text-xs uppercase tracking-wider text-amber-600 dark:text-amber-400 border-b border-border pb-2">Batch Details</h4>
                                            <div className="grid grid-cols-2 gap-4">
                                                <div className="space-y-2">
                                                    <Label className=" text-xs font-bold ml-1">Honey Variety</Label>
                                                    <Input
                                                        id="batch-honey-type"
                                                        name="batch-honey-type"
                                                        value={batchForm.honey_type}
                                                        onChange={e => setBatchForm({ ...batchForm, honey_type: e.target.value })}
                                                        placeholder="e.g. Acacia Noir"
                                                        className="rounded-xl h-11 bg-muted/50"
                                                    />
                                                </div>
                                                <div className="space-y-2">
                                                    <Label className=" text-xs font-bold ml-1">Harvest Date</Label>
                                                    <Input
                                                        id="batch-harvest-date"
                                                        name="batch-harvest-date"
                                                        type="date"
                                                        value={batchForm.harvest_date}
                                                        onChange={e => setBatchForm({ ...batchForm, harvest_date: e.target.value })}
                                                        className="rounded-xl h-11 bg-muted/50"
                                                    />
                                                </div>
                                                <div className="space-y-2">
                                                    <Label className=" text-xs font-bold ml-1">Packaged Date</Label>
                                                    <Input
                                                        id="batch-packaged-date"
                                                        name="batch-packaged-date"
                                                        type="date"
                                                        value={(batchForm as any).packaged_date || ''}
                                                        onChange={e => setBatchForm({ ...batchForm, packaged_date: e.target.value } as any)}
                                                        className="rounded-xl h-11 bg-muted/50"
                                                    />
                                                </div>
                                                <div className="space-y-2">
                                                    <Label className=" text-xs font-bold ml-1">Harvest Quantity (KG)</Label>
                                                    <Input
                                                        id="batch-quantity"
                                                        name="batch-quantity"
                                                        type="number"
                                                        value={batchForm.quantity_kg}
                                                        onChange={e => setBatchForm({ ...batchForm, quantity_kg: parseFloat(e.target.value) })}
                                                        className="rounded-xl h-11 bg-muted/50"
                                                    />
                                                </div>
                                                <div className="space-y-2">
                                                    <Label className=" text-xs font-bold ml-1">Processing Method</Label>
                                                    <Select onValueChange={(val) => setBatchForm({ ...batchForm, processing_method: val })} defaultValue={batchForm.processing_method}>
                                                        <SelectTrigger className="rounded-xl h-11 bg-muted/50">
                                                            <SelectValue placeholder="Select Method" />
                                                        </SelectTrigger>
                                                        <SelectContent>
                                                            <SelectItem value="Raw Filtered">Raw Filtered</SelectItem>
                                                            <SelectItem value="Creamed">Creamed</SelectItem>
                                                            <SelectItem value="Pasteurized">Pasteurized</SelectItem>
                                                            <SelectItem value="Comb Honey">Comb Honey</SelectItem>
                                                        </SelectContent>
                                                    </Select>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Source Info */}
                                        <div className="space-y-4">
                                            <h4 className="font-bold text-xs uppercase tracking-wider text-amber-600 dark:text-amber-400 border-b border-border pb-2">Source Origin</h4>
                                            <div className="grid grid-cols-2 gap-4">
                                                <div className="space-y-2">
                                                    <Label className=" text-xs font-bold ml-1">Farmer Name</Label>
                                                    <Input
                                                        id="batch-farmer-name"
                                                        name="batch-farmer-name"
                                                        value={(batchForm as any).farmer_name || ''}
                                                        onChange={e => setBatchForm({ ...batchForm, farmer_name: e.target.value } as any)}
                                                        placeholder="Farmer full name"
                                                        className="rounded-xl h-11 bg-muted/50"
                                                    />
                                                </div>
                                                <div className="space-y-2">
                                                    <Label className=" text-xs font-bold ml-1">Contact Phone</Label>
                                                    <Input
                                                        id="batch-farmer-phone"
                                                        name="batch-farmer-phone"
                                                        value={(batchForm as any).farmer_phone || ''}
                                                        onChange={e => setBatchForm({ ...batchForm, farmer_phone: e.target.value } as any)}
                                                        placeholder="+254..."
                                                        className="rounded-xl h-11 bg-muted/50"
                                                    />
                                                </div>
                                                <div className="space-y-2">
                                                    <Label className=" text-xs font-bold ml-1">Beekeeper Name</Label>
                                                    <Input
                                                        id="batch-beekeeper-name"
                                                        name="batch-beekeeper-name"
                                                        value={(batchForm as any).beekeeper_name || ''}
                                                        onChange={e => setBatchForm({ ...batchForm, beekeeper_name: e.target.value } as any)}
                                                        placeholder="Beekeeper full name"
                                                        className="rounded-xl h-11 bg-muted/50"
                                                    />
                                                </div>
                                                <div className="space-y-2">
                                                    <Label className=" text-xs font-bold ml-1">Beekeeper ID</Label>
                                                    <Input
                                                        id="batch-beekeeper-id"
                                                        name="batch-beekeeper-id"
                                                        value={(batchForm as any).beekeeper_id || ''}
                                                        onChange={e => setBatchForm({ ...batchForm, beekeeper_id: e.target.value } as any)}
                                                        placeholder="ID-..."
                                                        className="rounded-xl h-11 bg-muted/50"
                                                    />
                                                </div>
                                                <div className="space-y-2">
                                                    <Label className=" text-xs font-bold ml-1">County</Label>
                                                    <Input
                                                        id="batch-county"
                                                        name="batch-county"
                                                        value={(batchForm as any).location_county || ''}
                                                        onChange={e => setBatchForm({ ...batchForm, location_county: e.target.value } as any)}
                                                        placeholder="County"
                                                        className="rounded-xl h-11 bg-muted/50"
                                                    />
                                                </div>
                                                <div className="space-y-2">
                                                    <Label className=" text-xs font-bold ml-1">Region</Label>
                                                    <Input
                                                        id="batch-region"
                                                        name="batch-region"
                                                        value={(batchForm as any).location_region || ''}
                                                        onChange={e => setBatchForm({ ...batchForm, location_region: e.target.value } as any)}
                                                        placeholder="Region"
                                                        className="rounded-xl h-11 bg-muted/50"
                                                    />
                                                </div>
                                                <div className="space-y-2">
                                                    <Label className=" text-xs font-bold ml-1">Apiary Name</Label>
                                                    <Input
                                                        id="batch-apiary-name"
                                                        name="batch-apiary-name"
                                                        value={(batchForm as any).apiary_name || ''}
                                                        onChange={e => setBatchForm({ ...batchForm, apiary_name: e.target.value } as any)}
                                                        placeholder="Apiary name"
                                                        className="rounded-xl h-11 bg-muted/50"
                                                    />
                                                </div>
                                                <div className="grid grid-cols-2 gap-4">
                                                    <div className="space-y-2">
                                                        <Label className=" text-xs font-bold ml-1">Lat</Label>
                                                        <Input
                                                            id="batch-latitude"
                                                            name="batch-latitude"
                                                            type="number" step="any"
                                                            value={(batchForm as any).latitude || ''}
                                                            onChange={e => setBatchForm({ ...batchForm, latitude: parseFloat(e.target.value) } as any)}
                                                            placeholder="-1.23"
                                                            className="rounded-xl h-11 bg-muted/50"
                                                        />
                                                    </div>
                                                    <div className="space-y-2">
                                                        <Label className=" text-xs font-bold ml-1">Long</Label>
                                                        <Input
                                                            id="batch-longitude"
                                                            name="batch-longitude"
                                                            type="number" step="any"
                                                            value={(batchForm as any).longitude || ''}
                                                            onChange={e => setBatchForm({ ...batchForm, longitude: parseFloat(e.target.value) } as any)}
                                                            placeholder="36.8"
                                                            className="rounded-xl h-11 bg-muted/50"
                                                        />
                                                    </div>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Quality Metrics */}
                                        <div className="space-y-4">
                                            <h4 className="font-bold text-xs uppercase tracking-wider text-amber-600 dark:text-amber-400 border-b border-border pb-2">Quality Assurance</h4>
                                            <div className="grid grid-cols-3 gap-4">
                                                <div className="space-y-2">
                                                    <Label className=" text-xs font-bold ml-1">Grade</Label>
                                                    <Select onValueChange={(val) => setBatchForm({ ...batchForm, quality_grade: val } as any)} defaultValue="A">
                                                        <SelectTrigger className="rounded-xl h-11 bg-muted/50">
                                                            <SelectValue placeholder="Grade" />
                                                        </SelectTrigger>
                                                        <SelectContent>
                                                            <SelectItem value="A">Grade A (Premium)</SelectItem>
                                                            <SelectItem value="B">Grade B (Standard)</SelectItem>
                                                            <SelectItem value="C">Grade C (Industrial)</SelectItem>
                                                        </SelectContent>
                                                    </Select>
                                                </div>
                                                <div className="space-y-2">
                                                    <Label className=" text-xs font-bold ml-1">Moisture Level (%)</Label>
                                                    <Input
                                                        id="batch-moisture"
                                                        name="batch-moisture"
                                                        type="number"
                                                        step="0.1"
                                                        value={(batchForm as any).moisture_content || ''}
                                                        onChange={e => setBatchForm({ ...batchForm, moisture_content: parseFloat(e.target.value) } as any)}
                                                        placeholder="18.5"
                                                        className="rounded-xl h-11 bg-muted/50"
                                                    />
                                                </div>
                                                <div className="space-y-2">
                                                    <Label className=" text-xs font-bold ml-1">Color Grade</Label>
                                                    <Select onValueChange={(val) => setBatchForm({ ...batchForm, color_grade: val } as any)}>
                                                        <SelectTrigger className="rounded-xl h-11 bg-muted/50">
                                                            <SelectValue placeholder="Select Color" />
                                                        </SelectTrigger>
                                                        <SelectContent>
                                                            <SelectItem value="Water White">Water White</SelectItem>
                                                            <SelectItem value="Extra White">Extra White</SelectItem>
                                                            <SelectItem value="White">White</SelectItem>
                                                            <SelectItem value="Extra Light Amber">Extra Light Amber</SelectItem>
                                                            <SelectItem value="Light Amber">Light Amber</SelectItem>
                                                            <SelectItem value="Amber">Amber</SelectItem>
                                                            <SelectItem value="Dark Amber">Dark Amber</SelectItem>
                                                        </SelectContent>
                                                    </Select>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                    <DialogFooter>
                                        <Button onClick={handleSaveBatch} className={cn(glass.btnPrimary, "w-full h-10")}>Save Batch Record</Button>
                                    </DialogFooter>
                                </DialogContent>
                            </Dialog>

                            {/* Batch Details Dialog */}
                            <Dialog open={isBatchDetailsOpen} onOpenChange={setIsBatchDetailsOpen}>
                                <DialogContent className="rounded-2xl border border-border bg-card shadow-2xl max-w-2xl max-h-[90vh] overflow-y-auto">
                                    <DialogHeader>
                                        <DialogTitle className="text-2xl font-bold flex items-center gap-2">
                                            <Shield className="w-6 h-6 text-[#1B9157]" />
                                            Batch Verification
                                        </DialogTitle>
                                        <DialogDescription className="font-mono text-xs">
                                            Record ID: {selectedBatch?.block_hash}
                                        </DialogDescription>
                                    </DialogHeader>

                                    {selectedBatch && (
                                        <div className="space-y-8 py-4">
                                            {/* Header Status Card */}
                                            <div className="bg-muted/30 p-4 rounded-2xl flex justify-between items-center border border-border/50">
                                                <div>
                                                    <p className="text-xs font-bold text-muted-foreground">Batch Code</p>
                                                    <p className="text-xl font-bold font-mono text-primary">{selectedBatch.batch_code}</p>
                                                </div>
                                                <Badge variant="outline" className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 px-3 py-1 rounded-lg text-xs font-bold">
                                                    <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" /> Verified Batch
                                                </Badge>
                                            </div>

                                            <div className="grid grid-cols-2 gap-8">
                                                <div className="space-y-4">
                                                    <h4 className="font-bold text-xs border-b border-border/50 pb-2 flex items-center gap-2">
                                                        <Package className="w-4 h-4" /> Product Details
                                                    </h4>
                                                    <div className="space-y-3">
                                                        <div>
                                                            <p className="text-xs text-muted-foreground font-bold">Honey Type</p>
                                                            <p className="font-semibold">{selectedBatch.honey_type}</p>
                                                        </div>
                                                        <div>
                                                            <p className="text-xs text-muted-foreground font-bold">Quantity</p>
                                                            <p className="font-semibold">{selectedBatch.quantity_kg} KG</p>
                                                        </div>
                                                        <div>
                                                            <p className="text-xs text-muted-foreground font-bold">Processing</p>
                                                            <p className="font-semibold">{selectedBatch.processing_method}</p>
                                                        </div>
                                                        <div>
                                                            <p className="text-xs text-muted-foreground font-bold">Harvest Date</p>
                                                            <p className="font-mono text-sm">{selectedBatch.harvest_date}</p>
                                                        </div>
                                                    </div>
                                                </div>

                                                <div className="space-y-4">
                                                    <h4 className="font-bold text-xs border-b border-border/50 pb-2 flex items-center gap-2">
                                                        <Users className="w-4 h-4" /> Origin Source
                                                    </h4>
                                                    <div className="space-y-3">
                                                        <div>
                                                            <p className="text-xs text-muted-foreground font-bold">Farmer</p>
                                                            <p className="font-semibold">{selectedBatch.farmer_name || 'N/A'}</p>
                                                        </div>
                                                        <div>
                                                            <p className="text-xs text-muted-foreground font-bold">Beekeeper</p>
                                                            <p className="font-semibold">{selectedBatch.beekeeper_name || 'N/A'}</p>
                                                            <p className="text-xs text-muted-foreground">{selectedBatch.beekeeper_id}</p>
                                                        </div>
                                                        <div>
                                                            <p className="text-xs text-muted-foreground font-bold">Location</p>
                                                            <p className="font-semibold">{selectedBatch.location_county || 'N/A'}, {selectedBatch.location_region || ''}</p>
                                                            <p className="text-xs text-muted-foreground">{selectedBatch.apiary_name}</p>
                                                            {selectedBatch.latitude && (
                                                                <a
                                                                    href={`https://www.google.com/maps?q=${selectedBatch.latitude},${selectedBatch.longitude}`}
                                                                    target="_blank"
                                                                    rel="noopener noreferrer"
                                                                    className="text-xs text-blue-500 hover:underline flex items-center gap-1 mt-1"
                                                                >
                                                                    <MapPin className="w-3 h-3" /> View Map
                                                                </a>
                                                            )}
                                                        </div>
                                                        <div>
                                                            <p className="text-xs text-muted-foreground font-bold">Contact</p>
                                                            <p className="font-mono text-sm">{selectedBatch.farmer_phone || 'N/A'}</p>
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="space-y-4">
                                                <h4 className="font-bold text-xs border-b border-border/50 pb-2 flex items-center gap-2">
                                                    <Shield className="w-4 h-4" /> Quality Assurance
                                                </h4>
                                                <div className="grid grid-cols-3 gap-4">
                                                    <div className="bg-muted/30 p-3 rounded-xl text-center">
                                                        <p className="text-xs text-muted-foreground font-bold">Grade</p>
                                                        <p className="text-lg font-bold">{selectedBatch.quality_grade || 'A'}</p>
                                                    </div>
                                                    <div className="bg-muted/30 p-3 rounded-xl text-center">
                                                        <p className="text-xs text-muted-foreground font-bold">Moisture</p>
                                                        <p className="text-lg font-bold">{selectedBatch.moisture_content || 0}%</p>
                                                    </div>
                                                    <div className="bg-muted/30 p-3 rounded-xl text-center">
                                                        <p className="text-xs text-muted-foreground font-bold">Color</p>
                                                        <p className="text-sm font-bold mt-1">{selectedBatch.color_grade || 'N/A'}</p>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                    <DialogFooter>
                                        <Button onClick={() => setIsBatchDetailsOpen(false)} className="rounded-xl w-full">Close Verification</Button>
                                    </DialogFooter>
                                </DialogContent>
                            </Dialog>
                            </>)}
                        </TabsContent>

                        {/* --- FARMERS TAB --- */}
                        <TabsContent value="farmers" className="space-y-5">
                            {activeTab === 'farmers' && (<>
                            <PageHeader
                                icon={Users}
                                label="Partner Directory"
                                title="Farmers & Producers"
                                subtitle="Every partner linked with their user account, occupation, apiaries, hives, harvests, and traceability batches."
                                actions={
                                    <Button
                                        onClick={() => setIsFarmerModalOpen(true)}
                                        className={glass.btnPrimary}
                                    >
                                        <Plus className="mr-1.5 h-4 w-4" /> Register Farmer
                                    </Button>
                                }
                            />

                            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                                <GlassStatCard label="Total Partners" value={linkedFarmerDirectory.length} icon={Users} color="text-[#f59e0b]" />
                                <GlassStatCard
                                    label="Verified Accounts"
                                    value={linkedFarmerDirectory.filter((b) => b.verificationStatus === 'verified').length}
                                    icon={CheckCircle2}
                                    color="text-emerald-500"
                                    index={1}
                                />
                                <GlassStatCard
                                    label="Linked Hives"
                                    value={linkedFarmerDirectory.reduce((s, b) => s + b.hives.length, 0)}
                                    icon={Leaf}
                                    color="text-amber-500"
                                    index={2}
                                />
                                <GlassStatCard
                                    label="Total Partner Yield"
                                    value={`${linkedFarmerDirectory.reduce((s, b) => s + b.totalHarvestKg, 0).toFixed(1)} kg`}
                                    icon={Database}
                                    color="text-sky-500"
                                    index={3}
                                />
                            </div>

                            <div className={cn(glass.filterBar, "flex-col sm:flex-row sm:items-center justify-between")}>
                                <div className="relative w-full sm:max-w-xs">
                                    <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                                    <Input
                                        value={farmersSearch}
                                        onChange={(e) => setFarmersSearch(e.target.value)}
                                        placeholder="Search name, email, phone, county..."
                                        className="h-9 pl-9 text-xs rounded-lg bg-background border-border"
                                    />
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                    {(['all', 'farmer', 'apiarist', 'pollination'] as const).map((occKey) => {
                                        const count =
                                            occKey === 'all'
                                                ? linkedFarmerDirectory.length
                                                : linkedFarmerDirectory.filter((b) => b.occupation === occKey).length;
                                        return (
                                            <button
                                                key={occKey}
                                                type="button"
                                                onClick={() => setOccupationFilter(occKey)}
                                                className={cn(
                                                    "px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all border",
                                                    occupationFilter === occKey
                                                        ? "bg-amber-500/15 border-amber-500/40 text-foreground"
                                                        : "bg-background border-border text-muted-foreground hover:text-foreground hover:bg-muted/60"
                                                )}
                                            >
                                                {occKey === 'all' ? 'All' : formatBeeYieldOccupation(occKey)} ({count})
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            <div className={cn(glass.table)}>
                                <div className="overflow-x-auto">
                                    <Table>
                                        <TableHeader>
                                            <TableRow className="border-b border-border bg-muted/40 hover:bg-muted/40">
                                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Partner &amp; Account</TableHead>
                                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Occupation &amp; Location</TableHead>
                                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right">Apiaries / Hives</TableHead>
                                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right">Harvests &amp; Yield</TableHead>
                                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right">Batches</TableHead>
                                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Status</TableHead>
                                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right">Actions</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {(() => {
                                                const q = farmersSearch.trim().toLowerCase();
                                                const filteredFarmers = linkedFarmerDirectory.filter((b) => {
                                                    if (occupationFilter !== 'all' && b.occupation !== occupationFilter) return false;
                                                    if (!q) return true;
                                                    return [b.name, b.email, b.phone, b.farmName, b.locationDisplay, b.county, b.region, b.idNumber]
                                                        .filter(Boolean)
                                                        .join(' ')
                                                        .toLowerCase()
                                                        .includes(q);
                                                });
                                                if (filteredFarmers.length === 0) {
                                                    return (
                                                        <TableRow>
                                                            <TableCell colSpan={7} className="text-center py-16 text-xs text-muted-foreground">
                                                                No registered partners match your filter.
                                                            </TableCell>
                                                        </TableRow>
                                                    );
                                                }
                                                return filteredFarmers.map((b) => {
                                                    const initials = b.name.split(/\s+/).map((p) => p[0]).join('').slice(0, 2).toUpperCase();
                                                    return (
                                                        <TableRow
                                                            key={b.id}
                                                            onClick={() => openFarmerDrawer(b)}
                                                            className="hover:bg-[#1B9157]/[0.05] transition-colors border-b border-border/60 last:border-0 cursor-pointer group"
                                                        >
                                                            <TableCell className="px-4 py-3">
                                                                <div className="flex items-center gap-3">
                                                                    <div className="w-9 h-9 rounded-xl bg-[#1B9157]/12 border border-[#1B9157]/30 flex items-center justify-center font-extrabold text-xs text-[#1B9157] dark:text-emerald-300 shrink-0 group-hover:scale-105 transition-transform">
                                                                        {initials || 'F'}
                                                                    </div>
                                                                    <div className="min-w-0">
                                                                        <div className="font-bold text-xs text-foreground truncate group-hover:text-[#1B9157] transition-colors inline-flex items-center gap-1">
                                                                            <span>{b.name}</span>
                                                                            <ChevronRight className="w-3.5 h-3.5 text-muted-foreground/40 group-hover:text-[#1B9157] group-hover:translate-x-0.5 transition-all" />
                                                                        </div>
                                                                        <div className="text-[11px] text-muted-foreground truncate max-w-[200px]">
                                                                            {b.email || 'No email'}
                                                                        </div>
                                                                        <div className="text-xs font-mono text-muted-foreground/80">
                                                                            {b.phone || b.idNumber || (b.userId ? `UID ${b.userId.slice(0, 8)}` : '—')}
                                                                        </div>
                                                                    </div>
                                                                </div>
                                                            </TableCell>
                                                            <TableCell className="px-4 py-3">
                                                                <Badge
                                                                    variant="outline"
                                                                    className={cn(
                                                                        "rounded-md text-xs font-semibold uppercase",
                                                                        b.occupation === 'farmer'
                                                                            ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                                                                            : b.occupation === 'apiarist'
                                                                            ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30'
                                                                            : b.occupation === 'pollination'
                                                                            ? 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/30'
                                                                            : 'bg-muted/40 text-muted-foreground border-border'
                                                                    )}
                                                                >
                                                                    {b.occupationLabel}
                                                                </Badge>
                                                                <div className="text-[11px] text-muted-foreground mt-1 truncate max-w-[180px]">
                                                                    {b.farmName ? `${b.farmName} · ` : ''}{b.locationDisplay}
                                                                </div>
                                                            </TableCell>
                                                            <TableCell className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                                                                <div className="text-xs font-bold text-foreground">
                                                                    {b.apiaries.length} <span className="font-normal text-muted-foreground">sites</span>
                                                                </div>
                                                                <div className="text-[11px] text-muted-foreground">
                                                                    {b.hives.length} hives{b.acres > 0 ? ` · ${b.acres} ac` : ''}
                                                                </div>
                                                            </TableCell>
                                                            <TableCell className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                                                                <div className="text-xs font-bold text-[#f59e0b]">
                                                                    {b.totalHarvestKg.toFixed(1)} kg
                                                                </div>
                                                                <div className="text-[11px] text-muted-foreground">
                                                                    {b.harvests.length} {b.harvests.length === 1 ? 'harvest' : 'harvests'}
                                                                </div>
                                                            </TableCell>
                                                            <TableCell className="px-4 py-3 text-right tabular-nums">
                                                                <Badge variant="outline" className="text-xs font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30">
                                                                    {b.batches.length}
                                                                </Badge>
                                                            </TableCell>
                                                            <TableCell className="px-4 py-3">
                                                                <Badge
                                                                    variant="outline"
                                                                    className={cn(
                                                                        "rounded-md text-xs font-semibold",
                                                                        b.verificationStatus === 'verified' || b.certificationStatus === 'Certified'
                                                                            ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                                                                            : 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30'
                                                                    )}
                                                                >
                                                                    {b.verificationStatus === 'verified' ? 'Verified' : b.certificationStatus || 'Pending'}
                                                                </Badge>
                                                            </TableCell>
                                                            <TableCell className="px-4 py-3 text-right">
                                                                <div className="flex justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                                                                    <Button size="icon" variant="outline" className="rounded-lg w-8 h-8 border-border text-[#f59e0b] hover:bg-amber-500/10" onClick={() => openFarmerDrawer(b)} title="View 360° Linked Profile">
                                                                        <Eye className="h-3.5 w-3.5" />
                                                                    </Button>
                                                                    <Button size="icon" variant="outline" className="rounded-lg w-8 h-8 border-border hover:bg-muted" onClick={() => handleEditFarmer(b.rawFarmer)} title="Edit Partner">
                                                                        <Edit className="h-3.5 w-3.5" />
                                                                    </Button>
                                                                    <Button size="icon" variant="outline" className="rounded-lg w-8 h-8 border-border text-destructive hover:bg-destructive/10" onClick={() => handleDeleteFarmer(b.rawFarmer.id)} title="Delete Partner">
                                                                        <Trash2 className="h-3.5 w-3.5" />
                                                                    </Button>
                                                                </div>
                                                            </TableCell>
                                                        </TableRow>
                                                    );
                                                });
                                            })()}
                                        </TableBody>
                                    </Table>
                                </div>
                            </div>

                            {/* Farmer Registration Dialog */}
                            <Dialog open={isFarmerModalOpen} onOpenChange={(open) => { setIsFarmerModalOpen(open); if (!open) setEditingFarmer(null); }}>
                                <DialogContent className="rounded-2xl border border-border bg-card shadow-2xl max-w-2xl max-h-[90vh] overflow-y-auto">
                                    <DialogHeader>
                                        <DialogTitle className="text-xl font-extrabold font-display tracking-tight text-foreground">{editingFarmer ? 'Modify Partner' : 'Register Partner'}</DialogTitle>
                                        <DialogDescription>{editingFarmer ? 'Update beekeeper credentials.' : 'Add a new beekeeper to the directory.'}</DialogDescription>
                                    </DialogHeader>
                                    <div className="grid gap-6 py-4">
                                        <div className="grid grid-cols-2 gap-4">
                                            <div className="space-y-2">
                                                <Label htmlFor="farmer-fullname" className=" text-xs font-bold ml-1">Full Name</Label>
                                                <Input
                                                    id="farmer-fullname"
                                                    name="farmer-fullname"
                                                    placeholder="Full name"
                                                    value={farmerForm.name}
                                                    onChange={e => setFarmerForm({ ...farmerForm, name: e.target.value })}
                                                    className="rounded-xl h-12 bg-muted/50 border-border/50"
                                                />
                                            </div>
                                            <div className="space-y-2">
                                                <Label htmlFor="farmer-phone" className=" text-xs font-bold ml-1">Phone Number</Label>
                                                <Input
                                                    id="farmer-phone"
                                                    name="farmer-phone"
                                                    placeholder="+254 7XX XXX XXX"
                                                    value={farmerForm.phone}
                                                    onChange={e => setFarmerForm({ ...farmerForm, phone: e.target.value })}
                                                    className="rounded-xl h-12 bg-muted/50 border-border/50"
                                                />
                                            </div>
                                        </div>
                                        <div className="grid grid-cols-2 gap-4">
                                            <div className="space-y-2">
                                                <Label htmlFor="farmer-email" className=" text-xs font-bold ml-1">Email Address</Label>
                                                <Input
                                                    id="farmer-email"
                                                    name="farmer-email"
                                                    type="email"
                                                    placeholder="Email address"
                                                    value={farmerForm.email}
                                                    onChange={e => setFarmerForm({ ...farmerForm, email: e.target.value })}
                                                    className="rounded-xl h-12 bg-muted/50 border-border/50"
                                                />
                                            </div>
                                            <div className="space-y-2">
                                                <Label htmlFor="farmer-id-number" className=" text-xs font-bold ml-1">ID Number</Label>
                                                <Input
                                                    id="farmer-id-number"
                                                    name="farmer-id-number"
                                                    placeholder="National ID or Passport"
                                                    value={farmerForm.id_number}
                                                    onChange={e => setFarmerForm({ ...farmerForm, id_number: e.target.value })}
                                                    className="rounded-xl h-12 bg-muted/50 border-border/50"
                                                />
                                            </div>
                                        </div>
                                        <div className="grid grid-cols-3 gap-4">
                                            <div className="space-y-2">
                                                <Label htmlFor="farmer-county" className=" text-xs font-bold ml-1">County</Label>
                                                <Input
                                                    id="farmer-county"
                                                    name="farmer-county"
                                                    placeholder="Makueni"
                                                    value={farmerForm.county}
                                                    onChange={e => setFarmerForm({ ...farmerForm, county: e.target.value })}
                                                    className="rounded-xl h-12 bg-muted/50 border-border/50"
                                                />
                                            </div>
                                            <div className="space-y-2">
                                                <Label htmlFor="farmer-region" className=" text-xs font-bold ml-1">Region</Label>
                                                <Input
                                                    id="farmer-region"
                                                    name="farmer-region"
                                                    placeholder="Eastern"
                                                    value={farmerForm.region}
                                                    onChange={e => setFarmerForm({ ...farmerForm, region: e.target.value })}
                                                    className="rounded-xl h-12 bg-muted/50 border-border/50"
                                                />
                                            </div>
                                            <div className="space-y-2">
                                                <Label htmlFor="farmer-experience" className=" text-xs font-bold ml-1">Years Experience</Label>
                                                <Input
                                                    id="farmer-experience"
                                                    name="farmer-experience"
                                                    type="number"
                                                    value={farmerForm.experience_years}
                                                    onChange={e => setFarmerForm({ ...farmerForm, experience_years: parseInt(e.target.value) || 0 })}
                                                    className="rounded-xl h-12 bg-muted/50 border-border/50"
                                                />
                                            </div>
                                        </div>
                                        <div className="space-y-2">
                                            <Label htmlFor="farmer-location" className=" text-xs font-bold ml-1">Location Details / Ward</Label>
                                            <Input
                                                id="farmer-location"
                                                name="farmer-location"
                                                placeholder="Location or ward"
                                                value={farmerForm.location_name}
                                                onChange={e => setFarmerForm({ ...farmerForm, location_name: e.target.value })}
                                                className="rounded-xl h-12 bg-muted/50 border-border/50"
                                            />
                                        </div>
                                        <div className="space-y-2">
                                            <Label htmlFor="farmer-story" className=" text-xs font-bold ml-1">The Beekeeper's Story</Label>
                                            <Textarea
                                                id="farmer-story"
                                                name="farmer-story"
                                                placeholder="Brief background about the farmer..."
                                                value={farmerForm.story}
                                                onChange={e => setFarmerForm({ ...farmerForm, story: e.target.value })}
                                                className="rounded-xl min-h-[100px] bg-muted/50 border-border/50"
                                            />
                                        </div>
                                    </div>
                                    <DialogFooter>
                                        <Button onClick={handleSaveFarmer} className={cn(glass.btnPrimary, "w-full h-10")}>
                                            {editingFarmer ? 'Update Partner Records' : 'Register Farmer'}
                                        </Button>
                                    </DialogFooter>
                                </DialogContent>
                            </Dialog>
                            </>)}
                        </TabsContent>

                        {/* --- APIARIES TAB --- */}
                        <TabsContent value="apiaries" className="space-y-5">
                            {activeTab === 'apiaries' && (<>
                            <PageHeader
                                icon={MapPin}
                                label="Production Sites"
                                title="Apiary Locations"
                                subtitle="Manage honey production sites, GPS locations, acreage, and linked farmer accounts."
                                actions={
                                    <Button
                                        onClick={() => setIsApiaryModalOpen(true)}
                                        className={glass.btnPrimary}
                                    >
                                        <Plus className="mr-1.5 h-4 w-4" /> Register Apiary
                                    </Button>
                                }
                            />

                            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                                <GlassStatCard label="Total Apiaries" value={apiaries.length} icon={MapPin} color="text-[#f59e0b]" />
                                <GlassStatCard
                                    label="Active Sites"
                                    value={apiaries.filter((a) => String(a.status || 'active').toLowerCase() === 'active').length}
                                    icon={CheckCircle2}
                                    color="text-emerald-500"
                                    index={1}
                                />
                                <GlassStatCard label="Deployed Hives" value={hives.length} icon={Leaf} color="text-amber-500" index={2} />
                                <GlassStatCard
                                    label="Total Acreage"
                                    value={`${apiaries.reduce((s, a) => s + (Number(a.acres ?? a.size_acres ?? 0) || 0), 0).toFixed(1)} ac`}
                                    icon={Globe}
                                    color="text-sky-500"
                                    index={3}
                                />
                            </div>

                            <div className={cn(glass.filterBar, "flex-col sm:flex-row sm:items-center justify-between")}>
                                <div className="relative w-full sm:max-w-xs">
                                    <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                                    <Input
                                        value={apiarySearch}
                                        onChange={(e) => setApiarySearch(e.target.value)}
                                        placeholder="Search apiary, county, region..."
                                        className="h-9 pl-9 text-xs rounded-lg bg-background border-border"
                                    />
                                </div>
                                <Select value={apiaryFarmerFilter} onValueChange={setApiaryFarmerFilter}>
                                    <SelectTrigger className="w-full sm:w-[220px] h-9 rounded-lg text-xs bg-background border-border">
                                        <SelectValue placeholder="All Partners" />
                                    </SelectTrigger>
                                    <SelectContent className="rounded-xl border-border">
                                        <SelectItem value="all" className="text-xs">All Partners ({apiaries.length})</SelectItem>
                                        {linkedFarmerDirectory.map((b) => (
                                            <SelectItem key={b.id} value={b.id} className="text-xs">
                                                {b.name} ({b.apiaries.length})
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>

                            <div className={cn(glass.table)}>
                                <div className="overflow-x-auto">
                                    <Table>
                                        <TableHeader>
                                            <TableRow className="border-b border-border bg-muted/40 hover:bg-muted/40">
                                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Apiary Site</TableHead>
                                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Linked Farmer</TableHead>
                                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Location &amp; GPS</TableHead>
                                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right">Acres</TableHead>
                                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right">Hives</TableHead>
                                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Status</TableHead>
                                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right">Actions</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {(() => {
                                                const q = apiarySearch.trim().toLowerCase();
                                                const selectedFarmerObj = apiaryFarmerFilter !== 'all'
                                                    ? linkedFarmerDirectory.find((b) => b.id === apiaryFarmerFilter)
                                                    : null;
                                                const filteredApiaries = apiaries.filter((ap) => {
                                                    if (selectedFarmerObj && !selectedFarmerObj.apiaries.some((fa) => String(fa.id) === String(ap.id))) return false;
                                                    if (!q) return true;
                                                    return [ap.name, ap.location_name, ap.location_display, ap.county, ap.region, ap.farmer_name, ap.farmer?.name]
                                                        .filter(Boolean)
                                                        .join(' ')
                                                        .toLowerCase()
                                                        .includes(q);
                                                });
                                                if (filteredApiaries.length === 0) {
                                                    return (
                                                        <TableRow>
                                                            <TableCell colSpan={7} className="text-center py-16 text-xs text-muted-foreground">
                                                                No apiaries match your filter.
                                                            </TableCell>
                                                        </TableRow>
                                                    );
                                                }
                                                return filteredApiaries.map((apiary) => {
                                                    const linkedPartner = findLinkedFarmerForEntity(apiary, linkedFarmerDirectory);
                                                    const partnerLabel = linkedPartner?.name || apiary.farmer_name || apiary.farmers?.name || apiary.farmer?.name || farmerNameById[apiary.farmer_id] || 'Unassigned';
                                                    const siteHivesCount = hives.filter((h) => String(h.apiary_id) === String(apiary.id)).length || apiary.hive_count || 0;
                                                    const siteAcres = Number(apiary.acres ?? apiary.size_acres ?? 0);
                                                    return (
                                                        <TableRow key={apiary.id} className="hover:bg-muted/20 transition-colors border-b border-border/60 last:border-0">
                                                            <TableCell className="px-4 py-3">
                                                                <div className="font-bold text-xs text-foreground">{apiary.name}</div>
                                                                {apiary.apiary_code && (
                                                                    <div className="text-xs font-mono text-muted-foreground">{apiary.apiary_code}</div>
                                                                )}
                                                            </TableCell>
                                                            <TableCell className="px-4 py-3">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => (linkedPartner ? openFarmerDrawer(linkedPartner) : openFarmerForEntity(apiary))}
                                                                    className="text-left group/farmer"
                                                                >
                                                                    <div className="font-semibold text-xs text-foreground group-hover/farmer:text-[#f59e0b] group-hover/farmer:underline transition-colors">
                                                                        {partnerLabel}
                                                                    </div>
                                                                    {(linkedPartner?.email || apiary.farmer_email) && (
                                                                        <div className="text-xs text-muted-foreground truncate max-w-[160px]">
                                                                            {linkedPartner?.email || apiary.farmer_email}
                                                                        </div>
                                                                    )}
                                                                </button>
                                                            </TableCell>
                                                            <TableCell className="px-4 py-3">
                                                                <div className="text-xs font-medium text-foreground">
                                                                    {apiary.location_display || apiary.location_name || apiary.county || '—'}
                                                                </div>
                                                                {apiary.latitude && apiary.longitude ? (
                                                                    <a
                                                                        href={`https://www.google.com/maps?q=${apiary.latitude},${apiary.longitude}`}
                                                                        target="_blank"
                                                                        rel="noopener noreferrer"
                                                                        className="text-xs text-sky-600 dark:text-sky-400 hover:underline font-mono"
                                                                    >
                                                                        {Number(apiary.latitude).toFixed(4)}, {Number(apiary.longitude).toFixed(4)}
                                                                    </a>
                                                                ) : (
                                                                    <div className="text-xs text-muted-foreground">{apiary.region || ''}</div>
                                                                )}
                                                            </TableCell>
                                                            <TableCell className="px-4 py-3 text-right text-xs font-semibold tabular-nums text-muted-foreground">
                                                                {siteAcres > 0 ? siteAcres.toFixed(1) : '—'}
                                                            </TableCell>
                                                            <TableCell className="px-4 py-3 text-right">
                                                                <Badge variant="outline" className="rounded-md text-xs font-bold border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300 tabular-nums">
                                                                    {siteHivesCount} hives
                                                                </Badge>
                                                            </TableCell>
                                                            <TableCell className="px-4 py-3">
                                                                <Badge
                                                                    variant="outline"
                                                                    className={cn(
                                                                        "rounded-md text-xs font-semibold uppercase",
                                                                        String(apiary.status || 'active').toLowerCase() === 'active'
                                                                            ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                                                                            : "bg-muted text-muted-foreground border-border"
                                                                    )}
                                                                >
                                                                    {apiary.status || 'active'}
                                                                </Badge>
                                                            </TableCell>
                                                            <TableCell className="px-4 py-3 text-right">
                                                                <div className="flex justify-end gap-1.5">
                                                                    <Button size="icon" variant="outline" className="rounded-lg w-8 h-8 border-border hover:bg-amber-500/10 hover:text-[#f59e0b]" onClick={() => handleEditApiary(apiary)} title="Edit Apiary">
                                                                        <Edit className="h-3.5 w-3.5" />
                                                                    </Button>
                                                                    <Button size="icon" variant="outline" className="rounded-lg w-8 h-8 border-border text-destructive hover:bg-destructive/10" onClick={() => handleDeleteApiary(apiary.id)} title="Delete Apiary">
                                                                        <Trash2 className="h-3.5 w-3.5" />
                                                                    </Button>
                                                                </div>
                                                            </TableCell>
                                                        </TableRow>
                                                    );
                                                });
                                            })()}
                                        </TableBody>
                                    </Table>
                                </div>
                            </div>

                            {/* Apiary Modal */}
                            <Dialog open={isApiaryModalOpen} onOpenChange={(open) => { setIsApiaryModalOpen(open); if (!open) setEditingApiary(null); }}>
                                <DialogContent className="rounded-2xl border border-border bg-card shadow-2xl max-w-xl">
                                    <DialogHeader>
                                        <DialogTitle className="text-xl font-extrabold font-display tracking-tight text-foreground">{editingApiary ? 'Edit Apiary' : 'Add Apiary'}</DialogTitle>
                                        <DialogDescription>Set apiary details and assign a farmer.</DialogDescription>
                                    </DialogHeader>
                                    <div className="grid gap-6 py-4">
                                        <div className="space-y-2">
                                            <Label className=" text-xs font-bold ml-1">Apiary Name</Label>
                                            <Input
                                                id="apiary-name"
                                                name="apiary-name"
                                                placeholder="Apiary site name"
                                                value={apiaryForm.name}
                                                onChange={e => setApiaryForm({ ...apiaryForm, name: e.target.value })}
                                                className="rounded-xl h-12 bg-muted/50 border-border/50"
                                            />
                                        </div>
                                        <div className="grid grid-cols-2 gap-4">
                                            <div className="space-y-2">
                                                <Label className=" text-xs font-bold ml-1">County</Label>
                                                <Input
                                                    id="apiary-county"
                                                    name="apiary-county"
                                                    placeholder="Makueni"
                                                    value={apiaryForm.county}
                                                    onChange={e => setApiaryForm({ ...apiaryForm, county: e.target.value })}
                                                    className="rounded-xl h-12 bg-muted/50 border-border/50"
                                                />
                                            </div>
                                            <div className="space-y-2">
                                                <Label className=" text-xs font-bold ml-1">Region</Label>
                                                <Input
                                                    id="apiary-region"
                                                    name="apiary-region"
                                                    placeholder="Eastern"
                                                    value={apiaryForm.region}
                                                    onChange={e => setApiaryForm({ ...apiaryForm, region: e.target.value })}
                                                    className="rounded-xl h-12 bg-muted/50 border-border/50"
                                                />
                                            </div>
                                        </div>
                                        <div className="space-y-2">
                                            <Label className=" text-xs font-bold ml-1">Assigned Farmer</Label>
                                            <Select value={apiaryForm.farmer_id} onValueChange={val => setApiaryForm({ ...apiaryForm, farmer_id: val })}>
                                                <SelectTrigger className="rounded-xl h-12 bg-muted/50 border-border/50">
                                                    <SelectValue placeholder="Select Partner" />
                                                </SelectTrigger>
                                                <SelectContent className="rounded-xl border-border/50">
                                                    {farmers.map(f => (
                                                        <SelectItem key={f.id} value={f.id}>{f.name}</SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </div>
                                        <div className="grid grid-cols-2 gap-4">
                                            <div className="space-y-2">
                                                <Label className=" text-xs font-bold ml-1">Latitude</Label>
                                                <Input
                                                    id="apiary-latitude"
                                                    name="apiary-latitude"
                                                    type="number" step="any"
                                                    value={apiaryForm.latitude}
                                                    onChange={e => setApiaryForm({ ...apiaryForm, latitude: parseFloat(e.target.value) })}
                                                    className="rounded-xl h-12 bg-muted/50 border-border/50"
                                                />
                                            </div>
                                            <div className="space-y-2">
                                                <Label className=" text-xs font-bold ml-1">Longitude</Label>
                                                <Input
                                                    id="apiary-longitude"
                                                    name="apiary-longitude"
                                                    type="number" step="any"
                                                    value={apiaryForm.longitude}
                                                    onChange={e => setApiaryForm({ ...apiaryForm, longitude: parseFloat(e.target.value) })}
                                                    className="rounded-xl h-12 bg-muted/50 border-border/50"
                                                />
                                            </div>
                                        </div>
                                    </div>
                                    <DialogFooter>
                                        <Button onClick={handleSaveApiary} className={cn(glass.btnPrimary, "w-full h-10")}>
                                            {editingApiary ? 'Update Production Site' : 'Save Apiary'}
                                        </Button>
                                    </DialogFooter>
                                </DialogContent>
                            </Dialog>
                            </>)}
                        </TabsContent>

                        {/* --- HIVES TAB --- */}
                        <TabsContent value="hives" className="space-y-5">
                            {activeTab === 'hives' && (<>
                            <PageHeader
                                icon={Leaf}
                                label="Colony Assets"
                                title="Hive Registry"
                                subtitle="Individual hive units linked to their apiary sites and partner accounts."
                                actions={
                                    <Button
                                        onClick={() => setIsHiveModalOpen(true)}
                                        className={glass.btnPrimary}
                                    >
                                        <Plus className="mr-1.5 h-4 w-4" /> Register Hive
                                    </Button>
                                }
                            />

                            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                                <GlassStatCard label="Total Hives" value={hives.length} icon={Leaf} color="text-[#f59e0b]" />
                                <GlassStatCard
                                    label="Active Colonies"
                                    value={hives.filter((h) => String(h.status || 'active').toLowerCase().includes('active')).length}
                                    icon={CheckCircle2}
                                    color="text-emerald-500"
                                    index={1}
                                />
                                <GlassStatCard
                                    label="Apiaries Covered"
                                    value={new Set(hives.map((h) => h.apiary_id).filter(Boolean)).size}
                                    icon={MapPin}
                                    color="text-sky-500"
                                    index={2}
                                />
                                <GlassStatCard
                                    label="Linked Owners"
                                    value={new Set(hives.map((h) => h.owner_user_id || h.farmer_email || h.farmer_name).filter(Boolean)).size}
                                    icon={Users}
                                    color="text-amber-500"
                                    index={3}
                                />
                            </div>

                            <div className={cn(glass.filterBar, "flex-col sm:flex-row sm:items-center justify-between")}>
                                <div className="relative w-full sm:max-w-xs">
                                    <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                                    <Input
                                        value={hiveSearch}
                                        onChange={(e) => setHiveSearch(e.target.value)}
                                        placeholder="Search hive code, apiary, farmer..."
                                        className="h-9 pl-9 text-xs rounded-lg bg-background border-border"
                                    />
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                    <Select value={hiveFarmerFilter} onValueChange={setHiveFarmerFilter}>
                                        <SelectTrigger className="w-[180px] h-9 rounded-lg text-xs bg-background border-border">
                                            <SelectValue placeholder="All Partners" />
                                        </SelectTrigger>
                                        <SelectContent className="rounded-xl border-border">
                                            <SelectItem value="all" className="text-xs">All Partners</SelectItem>
                                            {linkedFarmerDirectory.map((b) => (
                                                <SelectItem key={b.id} value={b.id} className="text-xs">
                                                    {b.name} ({b.hives.length})
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                    <Select value={hiveApiaryFilter} onValueChange={setHiveApiaryFilter}>
                                        <SelectTrigger className="w-[180px] h-9 rounded-lg text-xs bg-background border-border">
                                            <SelectValue placeholder="All Apiaries" />
                                        </SelectTrigger>
                                        <SelectContent className="rounded-xl border-border">
                                            <SelectItem value="all" className="text-xs">All Apiaries</SelectItem>
                                            {apiaries.map((ap) => (
                                                <SelectItem key={ap.id} value={String(ap.id)} className="text-xs">
                                                    {ap.name}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                            </div>

                            <div className={cn(glass.table)}>
                                <div className="overflow-x-auto">
                                    <Table>
                                        <TableHeader>
                                            <TableRow className="border-b border-border bg-muted/40 hover:bg-muted/40">
                                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Farmer</TableHead>
                                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Apiary Sites</TableHead>
                                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right">Total Hives</TableHead>
                                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right">Active</TableHead>
                                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right">Actions</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {(() => {
                                                const q = hiveSearch.trim().toLowerCase();
                                                const selectedFarmerObj = hiveFarmerFilter !== 'all'
                                                    ? linkedFarmerDirectory.find((b) => b.id === hiveFarmerFilter)
                                                    : null;
                                                const filteredHives = hives.filter((hive) => {
                                                    if (hiveApiaryFilter !== 'all' && String(hive.apiary_id) !== hiveApiaryFilter) return false;
                                                    if (selectedFarmerObj && !selectedFarmerObj.hives.some((fh) => String(fh.id) === String(hive.id))) return false;
                                                    if (!q) return true;
                                                    return [
                                                        hive.hive_code,
                                                        hive.name,
                                                        hive.apiary_name,
                                                        hive.apiary?.name,
                                                        hive.farmer_name,
                                                        hive.farmer?.name,
                                                        hive.hive_type,
                                                        hive.type,
                                                    ].filter(Boolean).join(' ').toLowerCase().includes(q);
                                                });
                                                if (filteredHives.length === 0) {
                                                    return (
                                                        <TableRow>
                                                            <TableCell colSpan={5} className="text-center py-16 text-xs text-muted-foreground">
                                                                No hives match your filter.
                                                            </TableCell>
                                                        </TableRow>
                                                    );
                                                }
                                                const hiveGroups = new Map<string, {
                                                    key: string;
                                                    farmerName: string;
                                                    farmerEmail: string;
                                                    farmer: LinkedFarmerBundle | null;
                                                    hives: any[];
                                                    sites: Set<string>;
                                                    activeCount: number;
                                                }>();
                                                filteredHives.forEach((hive) => {
                                                    const linkedPartner = findLinkedFarmerForEntity(hive, linkedFarmerDirectory);
                                                    const partnerLabel = linkedPartner?.name || hive.farmer_name || hive.farmer?.name || 'Unassigned';
                                                    const key = linkedPartner?.id || `name:${partnerLabel.toLowerCase()}`;
                                                    const siteName = hive.apiaries?.name || hive.apiary?.name || hive.apiary_name || apiaryNameById[hive.apiary_id] || 'Assigned Site';
                                                    const isActive = String(hive.status || 'active').toLowerCase().includes('active');
                                                    const existing = hiveGroups.get(key);
                                                    if (existing) {
                                                        existing.hives.push(hive);
                                                        existing.sites.add(siteName);
                                                        if (isActive) existing.activeCount += 1;
                                                    } else {
                                                        hiveGroups.set(key, {
                                                            key,
                                                            farmerName: partnerLabel,
                                                            farmerEmail: linkedPartner?.email || hive.farmer_email || '',
                                                            farmer: linkedPartner,
                                                            hives: [hive],
                                                            sites: new Set([siteName]),
                                                            activeCount: isActive ? 1 : 0,
                                                        });
                                                    }
                                                });
                                                const sortedHiveGroups = Array.from(hiveGroups.values()).sort((a, b) => b.hives.length - a.hives.length);
                                                return sortedHiveGroups.map((grp) => {
                                                    const isExpanded = expandedHiveFarmerKey === grp.key;
                                                    const siteList = Array.from(grp.sites);
                                                    const initials = grp.farmerName.split(/\s+/).map((p) => p[0]).join('').slice(0, 2).toUpperCase();
                                                    return (
                                                        <React.Fragment key={grp.key}>
                                                            <TableRow
                                                                onClick={() => setExpandedHiveFarmerKey(isExpanded ? null : grp.key)}
                                                                className={cn(
                                                                    "hover:bg-[#1B9157]/[0.05] transition-colors border-b border-border/60 last:border-0 cursor-pointer group",
                                                                    isExpanded && "bg-[#1B9157]/[0.06]"
                                                                )}
                                                            >
                                                                <TableCell className="px-4 py-3">
                                                                    <div className="flex items-center gap-3">
                                                                        <ChevronDown
                                                                            className={cn(
                                                                                "w-4 h-4 text-[#1B9157] shrink-0 transition-transform duration-200",
                                                                                isExpanded && "rotate-180"
                                                                            )}
                                                                        />
                                                                        <div className="w-8 h-8 rounded-xl bg-[#1B9157]/12 border border-[#1B9157]/30 text-[#1B9157] dark:text-emerald-300 flex items-center justify-center text-xs font-extrabold shrink-0">
                                                                            {initials || 'F'}
                                                                        </div>
                                                                        <div className="min-w-0">
                                                                            <div className="font-bold text-xs text-foreground group-hover:text-[#1B9157] transition-colors truncate">
                                                                                {grp.farmerName}
                                                                            </div>
                                                                            {grp.farmerEmail && (
                                                                                <div className="text-[11px] text-muted-foreground truncate max-w-[200px]">
                                                                                    {grp.farmerEmail}
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                    </div>
                                                                </TableCell>
                                                                <TableCell className="px-4 py-3">
                                                                    <div className="text-xs font-medium text-foreground truncate max-w-[220px]">
                                                                        {siteList.slice(0, 2).join(', ')}{siteList.length > 2 ? ` +${siteList.length - 2} more` : ''}
                                                                    </div>
                                                                    <div className="text-xs text-muted-foreground">
                                                                        {siteList.length} {siteList.length === 1 ? 'apiary site' : 'apiary sites'}
                                                                    </div>
                                                                </TableCell>
                                                                <TableCell className="px-4 py-3 text-right font-mono tabular-nums">
                                                                    <span className="text-xs font-extrabold text-foreground">
                                                                        {grp.hives.length} hives
                                                                    </span>
                                                                </TableCell>
                                                                <TableCell className="px-4 py-3 text-right font-mono tabular-nums">
                                                                    <Badge variant="outline" className="rounded-md text-xs font-semibold bg-[#1B9157]/10 text-[#1B9157] dark:text-emerald-300 border-[#1B9157]/30">
                                                                        {grp.activeCount} active
                                                                    </Badge>
                                                                </TableCell>
                                                                <TableCell className="px-4 py-3 text-right">
                                                                    <Button
                                                                        type="button"
                                                                        size="sm"
                                                                        variant="outline"
                                                                        onClick={(e) => {
                                                                            e.stopPropagation();
                                                                            if (grp.farmer) openFarmerDrawer(grp.farmer);
                                                                            else openFarmerForEntity(grp.hives[0]);
                                                                        }}
                                                                        className="h-7 px-2.5 text-[11px] font-semibold rounded-lg border-border hover:border-[#1B9157]/40 hover:text-[#1B9157]"
                                                                    >
                                                                        Full Profile
                                                                    </Button>
                                                                </TableCell>
                                                            </TableRow>
                                                            {isExpanded && (
                                                                <TableRow className="bg-muted/15 hover:bg-muted/15 border-b border-border/60">
                                                                    <TableCell colSpan={5} className="p-3">
                                                                        <div className="rounded-xl border border-[#1B9157]/25 bg-card overflow-hidden">
                                                                            <div className="px-4 py-2 bg-[#1B9157]/[0.06] border-b border-border flex items-center justify-between text-[11px]">
                                                                                <span className="font-bold text-[#1B9157] dark:text-emerald-400">
                                                                                    {grp.farmerName}&apos;s Hives ({grp.hives.length})
                                                                                </span>
                                                                                <span className="text-muted-foreground font-mono">
                                                                                    {grp.activeCount}/{grp.hives.length} active
                                                                                </span>
                                                                            </div>
                                                                            <div className="max-h-72 overflow-y-auto divide-y divide-border/60">
                                                                                {grp.hives.map((hive) => (
                                                                                    <div key={hive.id} className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs hover:bg-muted/30">
                                                                                        <div className="flex items-center gap-3 min-w-0">
                                                                                            <span className="font-mono font-bold text-amber-600 dark:text-amber-400 shrink-0">
                                                                                                {hive.hive_code || hive.name || String(hive.id).slice(0, 8)}
                                                                                            </span>
                                                                                            <span className="text-foreground font-medium truncate">
                                                                                                {hive.apiaries?.name || hive.apiary?.name || hive.apiary_name || apiaryNameById[hive.apiary_id] || 'Assigned Site'}
                                                                                            </span>
                                                                                            <Badge variant="outline" className="text-xs font-semibold">
                                                                                                {hive.hive_type || hive.type || 'Langstroth'}
                                                                                            </Badge>
                                                                                        </div>
                                                                                        <div className="flex items-center gap-2 shrink-0">
                                                                                            <span className="text-[11px] text-muted-foreground font-mono hidden sm:inline">
                                                                                                {safeFormatDate(hive.installation_date || hive.created_at)}
                                                                                            </span>
                                                                                            <Badge
                                                                                                variant="outline"
                                                                                                className={cn(
                                                                                                    "rounded-md text-xs font-semibold uppercase",
                                                                                                    String(hive.status || 'active').toLowerCase().includes('active')
                                                                                                        ? "bg-[#1B9157]/10 text-[#1B9157] dark:text-emerald-300 border-[#1B9157]/30"
                                                                                                        : "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30"
                                                                                                )}
                                                                                            >
                                                                                                {hive.status || 'Active'}
                                                                                            </Badge>
                                                                                            <Button size="icon" variant="outline" className="rounded-lg w-7 h-7 border-border hover:bg-[#1B9157]/10 hover:text-[#1B9157]" onClick={() => handleEditHive(hive)} title="Edit Hive">
                                                                                                <Edit className="h-3 w-3" />
                                                                                            </Button>
                                                                                            <Button size="icon" variant="outline" className="rounded-lg w-7 h-7 border-border text-destructive hover:bg-destructive/10" onClick={() => handleDeleteHive(hive.id)} title="Delete Hive">
                                                                                                <Trash2 className="h-3 w-3" />
                                                                                            </Button>
                                                                                        </div>
                                                                                    </div>
                                                                                ))}
                                                                            </div>
                                                                        </div>
                                                                    </TableCell>
                                                                </TableRow>
                                                            )}
                                                        </React.Fragment>
                                                    );
                                                });
                                            })()}
                                        </TableBody>
                                    </Table>
                                </div>
                            </div>

                            {/* Hive Modal */}
                            <Dialog open={isHiveModalOpen} onOpenChange={(open) => { setIsHiveModalOpen(open); if (!open) setEditingHive(null); }}>
                                <DialogContent className="rounded-2xl border border-border bg-card shadow-2xl max-w-xl">
                                    <DialogHeader>
                                        <DialogTitle className="text-xl font-extrabold font-display tracking-tight text-foreground">{editingHive ? 'Edit Hive' : 'Add Hive'}</DialogTitle>
                                        <DialogDescription>Enter the hive details below.</DialogDescription>
                                    </DialogHeader>
                                    <div className="grid gap-6 py-4">
                                        <div className="grid grid-cols-2 gap-4">
                                            <div className="space-y-2">
                                                <Label className=" text-xs font-bold ml-1">Hive Code</Label>
                                                <Input
                                                    id="hive-code"
                                                    name="hive-code"
                                                    placeholder="HIVE-KIB-001"
                                                    value={hiveForm.hive_code}
                                                    onChange={e => setHiveForm({ ...hiveForm, hive_code: e.target.value })}
                                                    className="rounded-xl h-12 bg-muted/50 border-border/50"
                                                />
                                            </div>
                                            <div className="space-y-2">
                                                <Label className=" text-xs font-bold ml-1">Hive Type</Label>
                                                <Select value={hiveForm.type} onValueChange={val => setHiveForm({ ...hiveForm, type: val })}>
                                                    <SelectTrigger className="rounded-xl h-12 bg-muted/50 border-border/50">
                                                        <SelectValue />
                                                    </SelectTrigger>
                                                    <SelectContent className="rounded-xl border-border/50">
                                                        <SelectItem value="Langstroth">Langstroth</SelectItem>
                                                        <SelectItem value="KTB">Kenya Top Bar (KTB)</SelectItem>
                                                        <SelectItem value="Traditional">Traditional Log</SelectItem>
                                                    </SelectContent>
                                                </Select>
                                            </div>
                                        </div>
                                        <div className="space-y-2">
                                            <Label className=" text-xs font-bold ml-1">Target Apiary</Label>
                                            <Select value={hiveForm.apiary_id} onValueChange={val => setHiveForm({ ...hiveForm, apiary_id: val })}>
                                                <SelectTrigger className="rounded-xl h-12 bg-muted/50 border-border/50">
                                                    <SelectValue placeholder="Select Site" />
                                                </SelectTrigger>
                                                <SelectContent className="rounded-xl border-border/50">
                                                    {apiaries.map(a => (
                                                        <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </div>
                                        <div className="grid grid-cols-2 gap-4">
                                            <div className="space-y-2">
                                                <Label className=" text-xs font-bold ml-1">Installation Date</Label>
                                                <Input
                                                    id="hive-install-date"
                                                    name="hive-install-date"
                                                    type="date"
                                                    value={hiveForm.installation_date}
                                                    onChange={e => setHiveForm({ ...hiveForm, installation_date: e.target.value })}
                                                    className="rounded-xl h-12 bg-muted/50 border-border/50"
                                                />
                                            </div>
                                            <div className="space-y-2">
                                                <Label className=" text-xs font-bold ml-1">Health Status</Label>
                                                <Select value={hiveForm.status} onValueChange={val => setHiveForm({ ...hiveForm, status: val })}>
                                                    <SelectTrigger className="rounded-xl h-12 bg-muted/50 border-border/50">
                                                        <SelectValue />
                                                    </SelectTrigger>
                                                    <SelectContent className="rounded-xl border-border/50">
                                                        <SelectItem value="active">Active & Healthy</SelectItem>
                                                        <SelectItem value="weak">Weak Colony</SelectItem>
                                                        <SelectItem value="abandoned">Abandoned</SelectItem>
                                                        <SelectItem value="harvested">Recently Harvested</SelectItem>
                                                    </SelectContent>
                                                </Select>
                                            </div>
                                        </div>
                                        <div className="space-y-2">
                                            <Label className=" text-xs font-bold ml-1">Notes</Label>
                                            <Textarea
                                                id="hive-notes"
                                                name="hive-notes"
                                                placeholder="Condition of the box, queen status, etc."
                                                value={hiveForm.notes}
                                                onChange={e => setHiveForm({ ...hiveForm, notes: e.target.value })}
                                                className="rounded-xl bg-muted/50 border-border/50"
                                            />
                                        </div>
                                    </div>
                                    <DialogFooter>
                                        <Button onClick={handleSaveHive} className={cn(glass.btnPrimary, "w-full h-10")}>
                                            {editingHive ? 'Sync Unit Parameters' : 'Save Hive'}
                                        </Button>
                                    </DialogFooter>
                                </DialogContent>
                            </Dialog>
                            </>)}
                        </TabsContent>

                        {/* --- HARVESTS TAB --- */}
                        <TabsContent value="harvests" className="space-y-5">
                            {activeTab === 'harvests' && (<>
                            <PageHeader
                                icon={History}
                                label="Production Yield"
                                title="Honey Harvests"
                                subtitle="Every honey extraction logged across the network — linked to farmer accounts, hives, and traceability batches."
                                actions={
                                    <div className="flex items-center gap-2">
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            onClick={() => setActiveTab('batches')}
                                            className={glass.btnSecondary}
                                        >
                                            <Database className="w-3.5 h-3.5 text-[#f59e0b]" />
                                            <span>Traceability Batches ({batches.length})</span>
                                        </Button>
                                        <Button
                                            onClick={() => setIsHarvestModalOpen(true)}
                                            className={glass.btnPrimary}
                                        >
                                            <Plus className="mr-1.5 h-4 w-4" /> Record Harvest
                                        </Button>
                                    </div>
                                }
                            />

                            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                                <GlassStatCard label="Total Harvests" value={harvests.length} icon={History} color="text-[#f59e0b]" />
                                <GlassStatCard
                                    label="Total Honey Yield"
                                    value={`${harvests.reduce((s, h) => s + (Number(h.quantity_kg ?? h.weight_kg ?? 0) || 0), 0).toFixed(1)} kg`}
                                    icon={TrendingUp}
                                    color="text-emerald-500"
                                    index={1}
                                />
                                <GlassStatCard
                                    label="Avg per Harvest"
                                    value={`${harvests.length > 0 ? (harvests.reduce((s, h) => s + (Number(h.quantity_kg ?? h.weight_kg ?? 0) || 0), 0) / harvests.length).toFixed(1) : '0.0'} kg`}
                                    icon={Leaf}
                                    color="text-sky-500"
                                    index={2}
                                />
                                <GlassStatCard
                                    label="Linked Batches"
                                    value={batches.length}
                                    icon={Database}
                                    color="text-amber-500"
                                    index={3}
                                />
                            </div>

                            <div className={cn(glass.filterBar, "flex-col sm:flex-row sm:items-center justify-between")}>
                                <div className="relative w-full sm:max-w-xs">
                                    <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                                    <Input
                                        value={harvestSearch}
                                        onChange={(e) => setHarvestSearch(e.target.value)}
                                        placeholder="Search hive, farmer, batch code, honey..."
                                        className="h-9 pl-9 text-xs rounded-lg bg-background border-border"
                                    />
                                </div>
                                <Select value={harvestFarmerFilter} onValueChange={setHarvestFarmerFilter}>
                                    <SelectTrigger className="w-full sm:w-[220px] h-9 rounded-lg text-xs bg-background border-border">
                                        <SelectValue placeholder="All Partners" />
                                    </SelectTrigger>
                                    <SelectContent className="rounded-xl border-border">
                                        <SelectItem value="all" className="text-xs">All Partners ({harvests.length})</SelectItem>
                                        {linkedFarmerDirectory.map((b) => (
                                            <SelectItem key={b.id} value={b.id} className="text-xs">
                                                {b.name} ({b.harvests.length})
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>

                            <div className={cn(glass.table)}>
                                <div className="overflow-x-auto">
                                    <Table>
                                        <TableHeader>
                                            <TableRow className="border-b border-border bg-muted/40 hover:bg-muted/40">
                                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Farmer</TableHead>
                                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Occupation &amp; Origin</TableHead>
                                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right">Harvests</TableHead>
                                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right">Batches</TableHead>
                                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right">Total Yield</TableHead>
                                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right">Latest Harvest</TableHead>
                                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right">View</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {(() => {
                                                const q = harvestSearch.trim().toLowerCase();
                                                const selectedFarmerObj = harvestFarmerFilter !== 'all'
                                                    ? linkedFarmerDirectory.find((b) => b.id === harvestFarmerFilter)
                                                    : null;
                                                const filteredHarvests = harvests.filter((hr) => {
                                                    if (selectedFarmerObj && !selectedFarmerObj.harvests.some((fh) => String(fh.id) === String(hr.id))) return false;
                                                    if (!q) return true;
                                                    return [
                                                        hr.hive_code,
                                                        hr.hive?.hive_code,
                                                        hr.apiary_name,
                                                        hr.farmer_name,
                                                        hr.farmer?.name,
                                                        hr.batch_code,
                                                        hr.honey_type,
                                                    ].filter(Boolean).join(' ').toLowerCase().includes(q);
                                                });
                                                if (filteredHarvests.length === 0) {
                                                    return (
                                                        <TableRow>
                                                            <TableCell colSpan={7} className="text-center py-16 text-xs text-muted-foreground">
                                                                No harvest records match your filter.
                                                            </TableCell>
                                                        </TableRow>
                                                    );
                                                }
                                                const harvestGroupMap = new Map<string, {
                                                    key: string;
                                                    farmerName: string;
                                                    farmerEmail: string;
                                                    farmer: LinkedFarmerBundle | null;
                                                    harvests: any[];
                                                    batches: any[];
                                                    totalKg: number;
                                                    latestDate: string;
                                                }>();
                                                filteredHarvests.forEach((harvest) => {
                                                    const linkedPartner = findLinkedFarmerForEntity(harvest, linkedFarmerDirectory);
                                                    const partnerLabel = linkedPartner?.name || harvest.farmer_name || harvest.farmer?.name || farmerNameById[harvest.farmer_id] || harvest.harvester_name || 'Unassigned';
                                                    const key = linkedPartner?.id || `name:${partnerLabel.toLowerCase()}`;
                                                    const qty = Number(harvest.quantity_kg ?? harvest.weight_kg ?? 0) || 0;
                                                    const hDate = String(harvest.harvest_date || harvest.date || '');
                                                    const linkedBatch = harvest.batch_code
                                                        ? batches.find((b) => b.batch_code === harvest.batch_code)
                                                        : null;
                                                    const existing = harvestGroupMap.get(key);
                                                    if (existing) {
                                                        existing.harvests.push(harvest);
                                                        existing.totalKg += qty;
                                                        if (hDate && hDate > existing.latestDate) existing.latestDate = hDate;
                                                        if (linkedBatch && !existing.batches.some((b) => b.batch_code === linkedBatch.batch_code)) {
                                                            existing.batches.push(linkedBatch);
                                                        }
                                                    } else {
                                                        harvestGroupMap.set(key, {
                                                            key,
                                                            farmerName: partnerLabel,
                                                            farmerEmail: linkedPartner?.email || harvest.farmer_email || '',
                                                            farmer: linkedPartner,
                                                            harvests: [harvest],
                                                            batches: linkedPartner?.batches?.length ? [...linkedPartner.batches] : (linkedBatch ? [linkedBatch] : []),
                                                            totalKg: qty,
                                                            latestDate: hDate,
                                                        });
                                                    }
                                                });
                                                const groupedHarvestFarmers = Array.from(harvestGroupMap.values()).sort((a, b) => b.totalKg - a.totalKg || b.harvests.length - a.harvests.length);
                                                const maxYield = Math.max(1, ...groupedHarvestFarmers.map((g) => g.totalKg));
                                                return groupedHarvestFarmers.map((grp) => {
                                                    const initials = grp.farmerName.split(/\s+/).map((p) => p[0]).join('').slice(0, 2).toUpperCase();
                                                    const barPct = grp.totalKg > 0 ? Math.max(8, Math.round((grp.totalKg / maxYield) * 100)) : 0;
                                                    const openSplit = () => setFarmerSplitTarget({
                                                        farmerName: grp.farmerName,
                                                        farmerEmail: grp.farmerEmail,
                                                        farmer: grp.farmer,
                                                        harvests: grp.harvests,
                                                        batches: grp.batches,
                                                    });
                                                    return (
                                                        <TableRow
                                                            key={grp.key}
                                                            onClick={openSplit}
                                                            className="hover:bg-[#1B9157]/[0.05] transition-colors border-b border-border/60 last:border-0 cursor-pointer group"
                                                        >
                                                            <TableCell className="px-4 py-3">
                                                                <div className="flex items-center gap-3">
                                                                    <div className="w-9 h-9 rounded-xl bg-[#1B9157]/12 border border-[#1B9157]/30 text-[#1B9157] dark:text-emerald-300 flex items-center justify-center text-xs font-extrabold shrink-0">
                                                                        {initials || 'F'}
                                                                    </div>
                                                                    <div className="min-w-0">
                                                                        <div className="text-xs font-bold text-foreground group-hover:text-[#1B9157] transition-colors truncate">
                                                                            {grp.farmerName}
                                                                        </div>
                                                                        {grp.farmerEmail && (
                                                                            <div className="text-[11px] text-muted-foreground truncate max-w-[200px]">
                                                                                {grp.farmerEmail}
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                </div>
                                                            </TableCell>
                                                            <TableCell className="px-4 py-3">
                                                                <Badge variant="outline" className="text-xs font-semibold border-[#1B9157]/30 bg-[#1B9157]/10 text-[#1B9157] dark:text-emerald-300">
                                                                    {grp.farmer?.occupationLabel || 'Partner'}
                                                                </Badge>
                                                                <div className="text-[11px] text-muted-foreground mt-1 truncate max-w-[180px]">
                                                                    {grp.farmer?.locationDisplay || grp.harvests[0]?.apiary_name || '—'}
                                                                </div>
                                                            </TableCell>
                                                            <TableCell className="px-4 py-3 text-right font-mono tabular-nums">
                                                                <span className="text-xs font-bold text-foreground">
                                                                    {grp.harvests.length}
                                                                </span>
                                                            </TableCell>
                                                            <TableCell className="px-4 py-3 text-right font-mono tabular-nums">
                                                                <Badge variant="outline" className="text-xs font-semibold border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300">
                                                                    {grp.batches.length}
                                                                </Badge>
                                                            </TableCell>
                                                            <TableCell className="px-4 py-3 text-right font-mono tabular-nums">
                                                                <div className="text-xs font-extrabold text-[#1B9157] dark:text-emerald-400">
                                                                    {grp.totalKg.toFixed(1)} kg
                                                                </div>
                                                                {barPct > 0 && (
                                                                    <div className="mt-1 ml-auto h-1.5 w-20 rounded-full bg-muted overflow-hidden">
                                                                        <div
                                                                            className="h-full rounded-full bg-gradient-to-r from-[#1B9157] to-amber-500"
                                                                            style={{ width: `${barPct}%` }}
                                                                        />
                                                                    </div>
                                                                )}
                                                            </TableCell>
                                                            <TableCell className="px-4 py-3 text-right font-mono text-xs text-muted-foreground tabular-nums whitespace-nowrap">
                                                                {safeFormatDate(grp.latestDate)}
                                                            </TableCell>
                                                            <TableCell className="px-4 py-3 text-right">
                                                                <Button
                                                                    type="button"
                                                                    size="sm"
                                                                    variant="outline"
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        openSplit();
                                                                    }}
                                                                    className="h-7 px-2.5 text-[11px] font-semibold rounded-lg border-[#1B9157]/30 text-[#1B9157] hover:bg-[#1B9157] hover:text-white gap-1"
                                                                >
                                                                    <span>Harvests &amp; Batches</span>
                                                                    <ChevronRight className="w-3.5 h-3.5" />
                                                                </Button>
                                                            </TableCell>
                                                        </TableRow>
                                                    );
                                                });
                                            })()}
                                        </TableBody>
                                    </Table>
                                </div>
                            </div>

                            {/* Harvest Modal */}
                            <Dialog open={isHarvestModalOpen} onOpenChange={(open) => { setIsHarvestModalOpen(open); if (!open) setEditingHarvest(null); }}>
                                <DialogContent className="rounded-2xl border border-border bg-card shadow-2xl max-w-xl">
                                    <DialogHeader>
                                        <DialogTitle className="text-xl font-extrabold font-display tracking-tight text-foreground">{editingHarvest ? 'Edit Harvest' : 'Record Harvest'}</DialogTitle>
                                        <DialogDescription>Log honey yield from a specific hive.</DialogDescription>
                                    </DialogHeader>
                                    <div className="grid gap-6 py-4">
                                        <div className="grid grid-cols-2 gap-4">
                                            <div className="space-y-2">
                                                <Label className=" text-xs font-bold ml-1">Target Hive</Label>
                                                <Select value={harvestForm.hive_id} onValueChange={val => setHarvestForm({ ...harvestForm, hive_id: val })}>
                                                    <SelectTrigger className="rounded-xl h-12 bg-muted/50 border-border/50">
                                                        <SelectValue placeholder="Select Hive" />
                                                    </SelectTrigger>
                                                    <SelectContent className="rounded-xl border-border/50">
                                                        {hives.map(h => (
                                                            <SelectItem key={h.id} value={h.id}>{h.hive_code}</SelectItem>
                                                        ))}
                                                    </SelectContent>
                                                </Select>
                                            </div>
                                            <div className="space-y-2">
                                                <Label className=" text-xs font-bold ml-1">Harvest Date</Label>
                                                <Input
                                                    id="harvest-date"
                                                    name="harvest-date"
                                                    type="date"
                                                    value={harvestForm.harvest_date}
                                                    onChange={e => setHarvestForm({ ...harvestForm, harvest_date: e.target.value })}
                                                    className="rounded-xl h-12 bg-muted/50 border-border/50"
                                                />
                                            </div>
                                        </div>
                                        <div className="grid grid-cols-2 gap-4">
                                            <div className="space-y-2">
                                                <Label className=" text-xs font-bold ml-1">Yield (KG)</Label>
                                                <Input
                                                    id="harvest-weight"
                                                    name="harvest-weight"
                                                    type="number"
                                                    step="0.1"
                                                    value={harvestForm.quantity_kg}
                                                    onChange={e => setHarvestForm({ ...harvestForm, quantity_kg: parseFloat(e.target.value) || 0 })}
                                                    className="rounded-xl h-12 bg-muted/50 border-border/50"
                                                />
                                            </div>
                                            <div className="space-y-2">
                                                <Label className=" text-xs font-bold ml-1">Quality Score</Label>
                                                <Input
                                                    id="harvest-quality"
                                                    name="harvest-quality"
                                                    type="number"
                                                    min="0"
                                                    max="100"
                                                    value={harvestForm.quality_score}
                                                    onChange={e => setHarvestForm({ ...harvestForm, quality_score: parseInt(e.target.value) || 0 })}
                                                    className="rounded-xl h-12 bg-muted/50 border-border/50"
                                                />
                                            </div>
                                        </div>
                                        <div className="space-y-2">
                                            <Label className=" text-xs font-bold ml-1">Assigned Partner / Farmer</Label>
                                            <Select value={harvestForm.farmer_id} onValueChange={val => setHarvestForm({ ...harvestForm, farmer_id: val })}>
                                                <SelectTrigger className="rounded-xl h-12 bg-muted/50 border-border/50">
                                                    <SelectValue placeholder="Select Farmer" />
                                                </SelectTrigger>
                                                <SelectContent className="rounded-xl border-border/50">
                                                    {farmers.map(f => (
                                                        <SelectItem key={f.id} value={f.id}>{f.name}</SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </div>
                                        <div className="space-y-2">
                                            <Label className=" text-xs font-bold ml-1">Notes</Label>
                                            <Textarea
                                                id="harvest-notes"
                                                name="harvest-notes"
                                                placeholder="Specific observations during harvest..."
                                                value={harvestForm.notes}
                                                onChange={e => setHarvestForm({ ...harvestForm, notes: e.target.value })}
                                                className="rounded-xl bg-muted/50 border-border/50"
                                            />
                                        </div>
                                    </div>
                                    <DialogFooter>
                                        <Button onClick={handleSaveHarvest} className={cn(glass.btnPrimary, "w-full h-10")}>
                                            {editingHarvest ? 'Update Yield Records' : 'Record Yield'}
                                        </Button>
                                    </DialogFooter>
                                </DialogContent>
                            </Dialog>
                            </>)}
                        </TabsContent>

                        {/* --- TEAM MANAGEMENT (SUPER ADMIN ONLY) --- */}
                        {
                            isSuperAdmin && (
                                <TabsContent value="team" className="space-y-6 animate-in fade-in duration-300">
                                    {activeTab === 'team' && (<>
                                    <PageHeader
                                        icon={Shield}
                                        label="Administrative Control"
                                        title="Team Management"
                                        subtitle="Define administrative roles and control system permissions."
                                        actions={
                                            <Badge className="bg-primary/10 text-primary border-primary/20 px-4 py-1.5 rounded-xl font-bold text-xs tracking-tighter">
                                                {systemUsers.length} MEMBERS
                                            </Badge>
                                        }
                                    />

                                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
                                        {systemUsers.map((userObj) => (
                                            <div key={userObj.id} className={cn(glass.card, "group overflow-hidden")}>
                                                <div className="p-6 relative">
                                                    <div className="flex justify-between items-start mb-6">
                                                        <div className="flex items-center gap-4">
                                                            <div className="w-12 h-12 rounded-2xl bg-primary/10 flex items-center justify-center font-bold text-primary text-xl relative shadow-sm">
                                                                {userObj.email?.[0].toUpperCase()}
                                                                {userObj.role === 'super_admin' && (
                                                                    <div className="absolute -top-1 -right-1 bg-[#F4D03F] text-[#1A1A1A] rounded-xl p-0.5 shadow-lg border-2 border-[#1A1A1A]">
                                                                        <Crown className="w-3 h-3" />
                                                                    </div>
                                                                )}
                                                            </div>
                                                            <div className="flex-1 min-w-0">
                                                                <div className="text-lg font-bold tracking-tighter truncate">{userObj.first_name || 'Anonymous'} {userObj.last_name || ''}</div>
                                                                <div className="font-mono text-[11px] truncate opacity-50 uppercase tracking-wide">{userObj.email}</div>
                                                                {formatBeeYieldOccupation(userObj.occupation || userObj.user_role_type) && (
                                                                    <span className="inline-block mt-1 px-2 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-beeyield-green/10 text-beeyield-green border border-beeyield-green/20">
                                                                        {formatBeeYieldOccupation(userObj.occupation || userObj.user_role_type)}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </div>

                                                    <div className="space-y-4 pt-4 border-t border-border/70">
                                                        <div className="flex justify-between items-center">
                                                            <span className="text-xs font-bold text-muted-foreground uppercase tracking-wide">Authority</span>
                                                            <Select
                                                                defaultValue={userObj.role}
                                                                onValueChange={(value) => handleUpdateUserRole(userObj.id, value)}
                                                                disabled={userObj.role === 'super_admin' && userObj.email === user?.email}
                                                            >
                                                                <SelectTrigger className="w-32 h-8 rounded-xl text-xs font-bold border-none bg-background/50">
                                                                    <SelectValue />
                                                                </SelectTrigger>
                                                                <SelectContent className="rounded-xl">
                                                                    <SelectItem value="user">User</SelectItem>
                                                                    <SelectItem value="admin">Admin</SelectItem>
                                                                    <SelectItem value="super_admin">Super Admin</SelectItem>
                                                                </SelectContent>
                                                            </Select>
                                                        </div>

                                                        <div className="flex gap-2 pt-2">
                                                            <Button
                                                                variant="outline"
                                                                className="flex-1 rounded-xl h-10 border-border/50 text-xs font-bold hover:bg-primary/10 hover:text-primary transition-all active:scale-95"
                                                                onClick={() => handleEditUser(userObj)}
                                                            >
                                                                <Edit className="h-4 w-4 mr-2" /> Modify
                                                            </Button>
                                                            <Button
                                                                variant="outline"
                                                                className="flex-1 rounded-xl h-10 border-border/50 text-xs font-bold hover:bg-destructive/10 hover:text-destructive group-hover:border-destructive/30 transition-all active:scale-95"
                                                                onClick={() => handleDeleteUser(userObj.id)}
                                                                disabled={userObj.email === user?.email}
                                                            >
                                                                <UserMinus className="h-4 w-4 mr-2" /> Revoke
                                                            </Button>
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        ))}

                                        <div
                                            onClick={() => { setEditingUser(null); setUserForm({ first_name: '', last_name: '', email: '', password: '', role: 'user' }); setIsUserModalOpen(true); }}
                                            className="border-dashed border-2 border-[#F4D03F]/20 bg-background/20 rounded-3xl flex flex-col items-center justify-center p-8 text-muted-foreground hover:border-[#F4D03F]/50 hover:bg-[#F4D03F]/5 cursor-pointer transition-all group h-full min-h-[220px]"
                                        >
                                            <div className="p-4 rounded-full bg-[#F4D03F]/10 mb-4 group-hover:scale-110 transition-transform">
                                                <Users className="h-8 w-8 text-[#F4D03F]/50" />
                                            </div>
                                            <h3 className="font-bold text-xs text-[#F4D03F]">Add Member</h3>
                                            <p className="text-xs font-medium text-center mt-2 opacity-60">Initialize new account parameters</p>
                                        </div>
                                    </div>

                                    {/* User CRUD Dialog */}
                                    <Dialog open={isUserModalOpen} onOpenChange={setIsUserModalOpen}>
                                        <DialogContent className="rounded-2xl border border-border bg-card shadow-2xl sm:max-w-md">
                                            <DialogHeader>
                                                <DialogTitle className="text-xl font-extrabold font-display tracking-tight text-foreground">{editingUser ? 'Edit user' : 'Add user'}</DialogTitle>
                                                <DialogDescription>Set access and permissions.</DialogDescription>
                                            </DialogHeader>
                                            <div className="grid gap-5 py-4">
                                                <div className="grid grid-cols-2 gap-4">
                                                    <div className="space-y-2">
                                                        <Label htmlFor="user-firstname" className=" text-xs font-bold ml-1">First Name</Label>
                                                        <Input
                                                            id="user-firstname"
                                                            name="user-firstname"
                                                            placeholder="John"
                                                            value={userForm.first_name}
                                                            onChange={e => setUserForm({ ...userForm, first_name: e.target.value })}
                                                            className="rounded-xl h-12 bg-muted/50 border-border/50"
                                                        />
                                                    </div>
                                                    <div className="space-y-2">
                                                        <Label htmlFor="user-lastname" className=" text-xs font-bold ml-1">Last Name</Label>
                                                        <Input
                                                            id="user-lastname"
                                                            name="user-lastname"
                                                            placeholder="Doe"
                                                            value={userForm.last_name}
                                                            onChange={e => setUserForm({ ...userForm, last_name: e.target.value })}
                                                            className="rounded-xl h-12 bg-muted/50 border-border/50"
                                                        />
                                                    </div>
                                                </div>
                                                <div className="space-y-2">
                                                    <Label htmlFor="user-email" className=" text-xs font-bold ml-1">Email Address</Label>
                                                    <Input
                                                        id="user-email"
                                                        name="user-email"
                                                        type="email"
                                                        placeholder="User email address"
                                                        value={userForm.email}
                                                        onChange={e => setUserForm({ ...userForm, email: e.target.value })}
                                                        className="rounded-xl h-12 bg-muted/50 border-border/50"
                                                    />
                                                </div>
                                                {!editingUser && (
                                                    <div className="space-y-2">
                                                        <Label htmlFor="user-password" className=" text-xs font-bold ml-1">Access Password</Label>
                                                        <Input
                                                            id="user-password"
                                                            name="user-password"
                                                            type="password"
                                                            placeholder="••••••••"
                                                            value={userForm.password}
                                                            onChange={e => setUserForm({ ...userForm, password: e.target.value })}
                                                            className="rounded-xl h-12 bg-muted/50 border-border/50"
                                                        />
                                                    </div>
                                                )}
                                                <div className="space-y-2">
                                                    <Label className=" text-xs font-bold ml-1">Role</Label>
                                                    <Select value={userForm.role} onValueChange={(val) => setUserForm({ ...userForm, role: val })}>
                                                        <SelectTrigger className="w-full h-12 rounded-xl bg-muted/50 border-border/50">
                                                            <SelectValue placeholder="Select Role" />
                                                        </SelectTrigger>
                                                        <SelectContent className="rounded-xl">
                                                            <SelectItem value="user" className="font-bold">User</SelectItem>
                                                            <SelectItem value="admin" className="font-bold">Admin</SelectItem>
                                                            <SelectItem value="super_admin" className="font-bold">Super Admin</SelectItem>
                                                        </SelectContent>
                                                    </Select>
                                                </div>
                                            </div>
                                            <DialogFooter>
                                                <Button onClick={handleSaveUser} className={cn(glass.btnPrimary, "w-full h-10")}>
                                                    {editingUser ? 'Save Changes' : 'Add User'}
                                                </Button>
                                            </DialogFooter>
                                        </DialogContent>
                                    </Dialog>

                                    </>)}
                                </TabsContent>
                            )
                        }

                        {/* --- POLLINATION REQUESTS TAB --- */}
                        <TabsContent value="pollination" className="space-y-6">
                            {activeTab === 'pollination' && (<>
                            <PageHeader
                                icon={Bug}
                                label="Ecosystem Services"
                                title="Pollination Requests"
                                subtitle="Inbound service requests for crop pollination and hive placement."
                                actions={
                                    <Badge className="bg-primary/10 text-primary border-primary/20 px-4 py-1.5 rounded-xl font-bold text-xs">
                                        {pollinationRequests.length} REQUESTS
                                    </Badge>
                                }
                            />

                            <div className={cn(glass.section, "p-0 overflow-hidden")}>
                                <div className="overflow-x-auto">
                                    <Table>
                                        <TableHeader>
                                            <TableRow className="bg-amber-500/[0.07] dark:bg-amber-500/10 border-b border-border/80">
                                                <TableHead className="py-3 px-4 font-bold text-[11px] tracking-wider uppercase text-muted-foreground">Name</TableHead>
                                                <TableHead className="py-3 px-4 font-bold text-[11px] tracking-wider uppercase text-muted-foreground">Email</TableHead>
                                                <TableHead className="py-3 px-4 font-bold text-[11px] tracking-wider uppercase text-muted-foreground">Phone</TableHead>
                                                <TableHead className="py-3 px-4 font-bold text-[11px] tracking-wider uppercase text-muted-foreground">Crop Type</TableHead>
                                                <TableHead className="py-3 px-4 font-bold text-[11px] tracking-wider uppercase text-muted-foreground">Farm Size</TableHead>
                                                <TableHead className="py-3 px-4 font-bold text-[11px] tracking-wider uppercase text-muted-foreground">Location</TableHead>
                                                <TableHead className="py-3 px-4 font-bold text-[11px] tracking-wider uppercase text-muted-foreground">Date</TableHead>
                                                <TableHead className="py-3 px-4 font-bold text-[11px] tracking-wider uppercase text-muted-foreground">Status</TableHead>
                                                <TableHead className="py-3 px-4 font-bold text-[11px] tracking-wider uppercase text-muted-foreground text-right">Actions</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {pollinationRequests.length === 0 ? (
                                                <TableRow><TableCell colSpan={9} className="text-center h-48 text-muted-foreground font-medium">No pollination requests yet.</TableCell></TableRow>
                                            ) : (
                                                pollinationRequests.map((req) => (
                                                    <TableRow key={req.id} className="even:bg-muted/20 hover:bg-amber-500/[0.06] transition-colors duration-150 border-b border-border/50 last:border-0">
                                                        <TableCell className="px-6 font-bold">{req.name || req.first_name}</TableCell>
                                                        <TableCell className="px-6 text-sm">{req.email}</TableCell>
                                                        <TableCell className="px-6 text-xs font-mono tracking-tighter">{req.phone}</TableCell>
                                                        <TableCell className="px-6">
                                                            <Badge variant="outline" className="rounded-lg bg-primary/5 text-primary border-primary/10">
                                                                {req.crop_type || req.crop}
                                                            </Badge>
                                                        </TableCell>
                                                        <TableCell className="px-6">
                                                            <div className="font-bold text-xs">{req.farm_size || req.acreage || req.farm_size_acres} <span className="text-[11px] opacity-70">ACRES</span></div>
                                                        </TableCell>
                                                        <TableCell className="px-6 text-xs font-medium text-muted-foreground">{req.location || req.county}</TableCell>
                                                        <TableCell className="px-6 text-xs font-mono opacity-70">
                                                            {req.contract_start_date
                                                                ? `${new Date(req.contract_start_date).toLocaleDateString()} - ${new Date(req.contract_end_date).toLocaleDateString()}`
                                                                : new Date(req.created_at).toLocaleDateString()
                                                            }
                                                        </TableCell>
                                                        <TableCell className="px-6">
                                                            <Select defaultValue={req.status || 'pending'} onValueChange={(val) => adminService.updatePollinationRequestStatus(req.id, val).then(() => { toast.success('Status updated'); loadAllData(); })}>
                                                                <SelectTrigger className="h-8 w-[110px] rounded-xl text-[11px] font-bold bg-background/50 border-none">
                                                                    <SelectValue />
                                                                </SelectTrigger>
                                                                <SelectContent>
                                                                    <SelectItem value="pending">Pending</SelectItem>
                                                                    <SelectItem value="contacted">Contacted</SelectItem>
                                                                    <SelectItem value="completed">Completed</SelectItem>
                                                                    <SelectItem value="rejected">Rejected</SelectItem>
                                                                </SelectContent>
                                                            </Select>
                                                        </TableCell>
                                                        <TableCell className="px-6 text-right">
                                                            <div className="flex justify-end gap-2">
                                                                <Button size="icon" variant="outline" className="rounded-xl w-8 h-8 border-border/50 hover:bg-primary/10 hover:text-primary" onClick={() => handleViewPollination(req)}>
                                                                    <Search className="h-4 w-4" />
                                                                </Button>
                                                                <Button size="icon" variant="outline" className="rounded-xl w-8 h-8 border-border/50 text-destructive hover:bg-destructive/10" onClick={() => handleDeletePollination(req.id)}>
                                                                    <Trash2 className="h-4 w-4" />
                                                                </Button>
                                                            </div>
                                                        </TableCell>
                                                    </TableRow>
                                                ))
                                            )}
                                        </TableBody>
                                    </Table>
                                </div>
                            </div>

                            {/* Pollination Details Dialog */}
                            <Dialog open={isPollinationDetailsOpen} onOpenChange={setIsPollinationDetailsOpen}>
                                <DialogContent className="rounded-2xl border border-border bg-card shadow-2xl sm:max-w-md">
                                    <DialogHeader>
                                        <DialogTitle className="text-2xl font-bold flex gap-2 items-center">
                                            <Bug className="w-6 h-6 text-primary" /> Service Request
                                        </DialogTitle>
                                    </DialogHeader>
                                    {selectedPollination && (
                                        <div className="space-y-4">
                                            <div className="grid grid-cols-2 gap-4">
                                                <div className="space-y-1">
                                                    <p className="text-xs font-bold text-muted-foreground">Farmer</p>
                                                    <p className="font-bold">{selectedPollination.name || selectedPollination.first_name}</p>
                                                </div>
                                                <div className="space-y-1">
                                                    <p className="text-xs font-bold text-muted-foreground">Contact</p>
                                                    <p className="text-xs">{selectedPollination.email}</p>
                                                    <p className="text-xs font-mono">{selectedPollination.phone}</p>
                                                </div>
                                            </div>
                                            <div className="grid grid-cols-2 gap-4">
                                                <div className="space-y-1">
                                                    <p className="text-xs font-bold text-muted-foreground">Crop</p>
                                                    <Badge variant="secondary">{selectedPollination.crop_type || selectedPollination.crop}</Badge>
                                                </div>
                                                <div className="space-y-1">
                                                    <p className="text-xs font-bold text-muted-foreground">Size</p>
                                                    <p className="font-bold">{selectedPollination.farm_size || selectedPollination.acreage} Acres</p>
                                                </div>
                                            </div>
                                            <div className="space-y-1">
                                                <p className="text-xs font-bold text-muted-foreground">Location</p>
                                                <p className="font-medium">{selectedPollination.location || selectedPollination.county}</p>
                                            </div>
                                            <div className="space-y-1 pt-2 border-t border-border/10">
                                                <p className="text-xs font-bold text-muted-foreground">Additional Notes</p>
                                                <p className="text-sm text-muted-foreground bg-muted/50 p-3 rounded-xl">
                                                    "{selectedPollination.notes || selectedPollination.message || 'No additional notes provided.'}"
                                                </p>
                                            </div>
                                        </div>
                                    )}
                                </DialogContent>
                            </Dialog>
                            </>)}
                        </TabsContent>

                        {/* --- CONTACT REQUESTS TAB --- */}
                        <TabsContent value="contact" className="space-y-6">
                            {activeTab === 'contact' && (<>
                            <PageHeader
                                icon={MessageSquare}
                                label="Public Relations"
                                title="Contact Submissions"
                                subtitle="Inbound messages and inquiries from the official portal."
                                actions={
                                    <Badge variant="outline" className="px-3 py-1 bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30 text-xs font-semibold rounded-lg">
                                        {contacts.length} Messages
                                    </Badge>
                                }
                            />

                            <div className={cn(glass.section, "p-0 overflow-hidden")}>
                                <div className="overflow-x-auto">
                                    <Table>
                                        <TableHeader>
                                            <TableRow className="bg-amber-500/[0.07] dark:bg-amber-500/10 border-b border-border/80">
                                                <TableHead className="py-3 px-4 font-bold text-[11px] tracking-wider uppercase text-muted-foreground">Sender</TableHead>
                                                <TableHead className="py-3 px-4 font-bold text-[11px] tracking-wider uppercase text-muted-foreground">Contact Info</TableHead>
                                                <TableHead className="py-3 px-4 font-bold text-[11px] tracking-wider uppercase text-muted-foreground">Subject</TableHead>
                                                <TableHead className="py-3 px-4 font-bold text-[11px] tracking-wider uppercase text-muted-foreground max-w-md">Message Preview</TableHead>
                                                <TableHead className="py-3 px-4 font-bold text-[11px] tracking-wider uppercase text-muted-foreground">Date</TableHead>
                                                <TableHead className="py-3 px-4 font-bold text-[11px] tracking-wider uppercase text-muted-foreground">Status</TableHead>
                                                <TableHead className="py-3 px-4 font-bold text-[11px] tracking-wider uppercase text-muted-foreground text-right">Actions</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {contacts.length === 0 ? (
                                                <TableRow><TableCell colSpan={7} className="text-center h-48 text-muted-foreground font-medium">No contact messages yet.</TableCell></TableRow>
                                            ) : (
                                                contacts.map((contact) => (
                                                    <TableRow key={contact.id} className="even:bg-muted/20 hover:bg-amber-500/[0.06] transition-colors duration-150 border-b border-border/50 last:border-0">
                                                        <TableCell className="px-6">
                                                            <div className="font-bold text-sm tracking-tight">{contact.name || `${contact.first_name} ${contact.last_name}`}</div>
                                                        </TableCell>
                                                        <TableCell className="px-6">
                                                            <div className="text-xs font-medium opacity-80">{contact.email}</div>
                                                            <div className="text-[11px] font-mono text-muted-foreground">{contact.phone || ''}</div>
                                                        </TableCell>
                                                        <TableCell className="px-6">
                                                            <Badge variant="outline" className="rounded-lg text-[11px] font-bold tracking-wide bg-muted/30">
                                                                {contact.subject?.toUpperCase() || 'GENERAL'}
                                                            </Badge>
                                                        </TableCell>
                                                        <TableCell className="px-6 text-[11px] text-muted-foreground max-w-md truncate font-medium">
                                                            {contact.message}
                                                        </TableCell>
                                                        <TableCell className="px-6 text-xs font-mono opacity-70">
                                                            {new Date(contact.created_at).toLocaleDateString()}
                                                        </TableCell>
                                                        <TableCell className="px-6">
                                                            <Select defaultValue={contact.status || 'new'} onValueChange={(val) => adminService.updateContactRequestStatus(contact.id, val).then(() => { toast.success('Status updated'); loadAllData(); })}>
                                                                <SelectTrigger className="h-8 w-[90px] rounded-xl text-[11px] font-bold bg-background/50 border-none">
                                                                    <SelectValue />
                                                                </SelectTrigger>
                                                                <SelectContent>
                                                                    <SelectItem value="new">New</SelectItem>
                                                                    <SelectItem value="read">Read</SelectItem>
                                                                    <SelectItem value="replied">Replied</SelectItem>
                                                                </SelectContent>
                                                            </Select>
                                                        </TableCell>
                                                        <TableCell className="px-6 text-right">
                                                            <div className="flex justify-end gap-2">
                                                                <Button size="icon" variant="outline" className="rounded-xl w-8 h-8 border-border/50 hover:bg-primary/10 hover:text-primary" onClick={() => handleViewContact(contact)}>
                                                                    <Search className="h-4 w-4" />
                                                                </Button>
                                                                <Button size="icon" variant="outline" className="rounded-xl w-8 h-8 border-border/50 text-destructive hover:bg-destructive/10" onClick={() => handleDeleteContact(contact.id)}>
                                                                    <Trash2 className="h-4 w-4" />
                                                                </Button>
                                                            </div>
                                                        </TableCell>
                                                    </TableRow>
                                                ))
                                            )}
                                        </TableBody>
                                    </Table>
                                </div>
                            </div>

                            {/* Contact Details Dialog */}
                            <Dialog open={isContactDetailsOpen} onOpenChange={setIsContactDetailsOpen}>
                                <DialogContent className="rounded-2xl border border-border bg-card shadow-2xl sm:max-w-xl max-h-[85vh] overflow-y-auto">
                                    <DialogHeader>
                                        <DialogTitle className="text-2xl font-bold flex gap-2 items-center">
                                            <MessageSquare className="w-6 h-6 text-primary" /> Message Details
                                        </DialogTitle>
                                    </DialogHeader>
                                    {selectedContact && (
                                        <div className="space-y-6">
                                            {/* Header Section */}
                                            <div className="flex justify-between items-start border-b border-border/10 pb-4">
                                                <div>
                                                    <p className="font-bold text-lg">{selectedContact.name || `${selectedContact.first_name} ${selectedContact.last_name}`}</p>
                                                    <div className="flex flex-col gap-0.5 mt-1">
                                                        <div className="flex items-center gap-2 text-sm text-muted-foreground">
                                                            <Mail className="w-3 h-3" /> {selectedContact.email}
                                                        </div>
                                                        {selectedContact.phone && (
                                                            <div className="flex items-center gap-2 text-sm text-muted-foreground">
                                                                <Phone className="w-3 h-3" /> {selectedContact.phone}
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                                <div className="text-right">
                                                    <Badge variant="outline" className="mb-2">{new Date(selectedContact.created_at).toLocaleDateString()}</Badge>
                                                    <div className="flex justify-end">
                                                        <Badge className="bg-primary/10 text-primary border-none text-xs tracking-wider">
                                                            {selectedContact.inquiry_type || 'General'}
                                                        </Badge>
                                                    </div>
                                                </div>
                                            </div>

                                            {/* Location & Context */}
                                            <div className="grid grid-cols-2 gap-4">
                                                {(selectedContact.city || selectedContact.state || selectedContact.country) && (
                                                    <div className="space-y-1">
                                                        <p className="text-xs font-bold text-muted-foreground">Location</p>
                                                        <p className="text-sm font-medium">
                                                            {[selectedContact.city, selectedContact.state, selectedContact.country].filter(Boolean).join(', ')}
                                                        </p>
                                                    </div>
                                                )}
                                                {selectedContact.company && (
                                                    <div className="space-y-1">
                                                        <p className="text-xs font-bold text-muted-foreground">Company</p>
                                                        <p className="text-sm font-medium">{selectedContact.company}</p>
                                                    </div>
                                                )}
                                            </div>

                                            {/* Grower Specifics */}
                                            {(selectedContact.farm_name || selectedContact.crop_type) && (
                                                <div className="bg-muted/30 p-3 rounded-xl space-y-3">
                                                    <p className="text-xs font-bold text-primary flex items-center gap-2">
                                                        <Leaf className="w-3 h-3" /> Farm Details
                                                    </p>
                                                    <div className="grid grid-cols-2 gap-4 text-sm">
                                                        {selectedContact.farm_name && (
                                                            <div><span className="text-muted-foreground text-xs block">Farm Name</span>{selectedContact.farm_name}</div>
                                                        )}
                                                        {selectedContact.crop_type && (
                                                            <div><span className="text-muted-foreground text-xs block">Crop</span>{selectedContact.crop_type}</div>
                                                        )}
                                                        {selectedContact.acres && (
                                                            <div><span className="text-muted-foreground text-xs block">Size</span>{selectedContact.acres} Acres</div>
                                                        )}
                                                    </div>
                                                </div>
                                            )}

                                            {/* Beekeeper Specifics */}
                                            {(selectedContact.apiary_name || selectedContact.hive_count) && (
                                                <div className="bg-muted/30 p-3 rounded-xl space-y-3">
                                                    <p className="text-xs font-bold text-primary flex items-center gap-2">
                                                        <Database className="w-3 h-3" /> Apiary Details
                                                    </p>
                                                    <div className="grid grid-cols-2 gap-4 text-sm">
                                                        {selectedContact.apiary_name && (
                                                            <div><span className="text-muted-foreground text-xs block">Apiary Name</span>{selectedContact.apiary_name}</div>
                                                        )}
                                                        {selectedContact.hive_count && (
                                                            <div><span className="text-muted-foreground text-xs block">Hive Count</span>{selectedContact.hive_count}</div>
                                                        )}
                                                        {selectedContact.experience_years && (
                                                            <div><span className="text-muted-foreground text-xs block">Experience</span>{selectedContact.experience_years} Years</div>
                                                        )}
                                                    </div>
                                                </div>
                                            )}

                                            {/* Message Body */}
                                            <div className="space-y-2">
                                                <p className="text-xs font-bold text-muted-foreground">
                                                    {selectedContact.topic || selectedContact.subject || 'Message'}
                                                </p>
                                                <div className="bg-muted/20 p-4 rounded-xl border border-border/50">
                                                    <p className="text-sm leading-relaxed whitespace-pre-wrap">{selectedContact.message}</p>
                                                </div>
                                            </div>

                                            <div className="pt-2 flex justify-end">
                                                <Button variant="outline" className="rounded-full text-xs font-bold" onClick={() => window.open(`mailto:${selectedContact.email}`, '_self', 'noopener,noreferrer')}>
                                                    <Mail className="w-3 h-3 mr-2" /> Reply via Email
                                                </Button>
                                            </div>
                                        </div>
                                    )}
                                </DialogContent>
                            </Dialog>
                            </>)}
                        </TabsContent>

                        {/* --- NEWSLETTER TAB --- */}
                        <TabsContent value="newsletter" className="space-y-6">
                            {activeTab === 'newsletter' && (<>
                            <PageHeader
                                icon={Mail}
                                label="Audience Growth"
                                title="Newsletter Subscribers"
                                subtitle="Directory of active email subscriptions and mailing lists."
                            />

                            <div className={cn(glass.section, "p-0 overflow-hidden")}>
                                <Table>
                                    <TableHeader>
                                        <TableRow className="bg-amber-500/[0.07] dark:bg-amber-500/10 border-b border-border/80">
                                            <TableHead className="py-3 px-4 font-bold text-[11px] tracking-wider uppercase text-muted-foreground">Email Address</TableHead>
                                            <TableHead className="py-3 px-4 font-bold text-[11px] tracking-wider uppercase text-muted-foreground">Subscriber Name</TableHead>
                                            <TableHead className="py-3 px-4 font-bold text-[11px] tracking-wider uppercase text-muted-foreground">Subscription Date</TableHead>
                                            <TableHead className="py-3 px-4 font-bold text-[11px] tracking-wider uppercase text-muted-foreground text-right">Actions</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {subscribers.length === 0 ? (
                                            <TableRow><TableCell colSpan={4} className="text-center h-48 text-muted-foreground font-medium">No subscribers yet.</TableCell></TableRow>
                                        ) : (
                                            subscribers.map((sub) => (
                                                <TableRow key={sub.id} className="even:bg-muted/20 hover:bg-amber-500/[0.06] transition-colors duration-150 border-b border-border/50 last:border-0">
                                                    <TableCell className="px-6">
                                                        <div className="font-bold text-primary tracking-tight">{sub.email}</div>
                                                    </TableCell>
                                                    <TableCell className="px-6 font-medium text-muted-foreground">
                                                        {sub.first_name || <span className="text-xs font-bold opacity-50">ANONYMOUS</span>}
                                                    </TableCell>
                                                    <TableCell className="px-6 text-xs font-mono opacity-70">
                                                        {new Date(sub.created_at).toLocaleString()}
                                                    </TableCell>
                                                    <TableCell className="px-6 text-right">
                                                        <Button size="icon" variant="outline" className="rounded-xl w-8 h-8 border-border/50 text-destructive hover:bg-destructive/10" onClick={() => handleDeleteSubscriber(sub.id)}>
                                                            <Trash2 className="h-4 w-4" />
                                                        </Button>
                                                    </TableCell>
                                                </TableRow>
                                            ))
                                        )}
                                    </TableBody>
                                </Table>
                            </div>
                            </>)}
                        </TabsContent>

                        {/* --- NEW EXTENDED TABS --- */}
                        <TabsContent value="activity">
                            {activeTab === 'activity' && (<>
                            <ActivityLogTab />
                            </>)}
                        </TabsContent>

                        <TabsContent value="tracing">
                            {activeTab === 'tracing' && (<>
                            <TracingHistoryTab />
                            </>)}
                        </TabsContent>

                        <TabsContent value="documents">
                            {activeTab === 'documents' && (<>
                            <DocumentsRegistryTab />
                            </>)}
                        </TabsContent>

                        <TabsContent value="payments">
                            {activeTab === 'payments' && (<>
                            <PaymentsTab />
                            </>)}
                        </TabsContent>

                        <TabsContent value="accounts">
                            {activeTab === 'accounts' && (<>
                            <AccountsTab
                                linkedDirectory={linkedFarmerDirectory}
                                onSelectFarmer={openFarmerDrawer}
                                onRefreshParent={loadAllData}
                            />
                            </>)}
                        </TabsContent>

                        <TabsContent value="invoices">
                            {activeTab === 'invoices' && (<>
                            <InvoicesTab />
                            </>)}
                        </TabsContent>

                        <TabsContent value="recruitment">
                            {activeTab === 'recruitment' && (<>
                            <RecruitmentTab />
                            </>)}
                        </TabsContent>
                    </Tabs>
                </div>

                {/* Divided Farmer Popup: Harvests (Left) | Batches (Right) */}
                <FarmerHarvestsBatchesDialog
                    target={farmerSplitTarget}
                    open={Boolean(farmerSplitTarget)}
                    onClose={() => setFarmerSplitTarget(null)}
                    onOpenFullProfile={(target) => {
                        setFarmerSplitTarget(null);
                        if (target.farmer) {
                            openFarmerDrawer(target.farmer);
                        } else {
                            openFarmerForEntity(target.harvests[0] || target.batches[0] || {
                                full_name: target.farmerName,
                                email: target.farmerEmail,
                            });
                        }
                    }}
                    onViewBatch={(batch) => {
                        setFarmerSplitTarget(null);
                        handleViewBatch(batch);
                    }}
                    onEditBatch={(batch) => {
                        setFarmerSplitTarget(null);
                        handleEditBatch(batch);
                    }}
                    onDeleteBatch={handleDeleteBatch}
                    onEditHarvest={(harvest) => {
                        setFarmerSplitTarget(null);
                        handleEditHarvest(harvest);
                    }}
                    onDeleteHarvest={handleDeleteHarvest}
                />

                {/* Global 360° Farmer / Account / Apiaries / Hives / Harvests / Batches Drawer */}
                <FarmerProfileDrawer
                    farmer={selectedFarmerBundle}
                    open={Boolean(selectedFarmerBundle)}
                    onClose={closeFarmerDrawer}
                    onEditFarmer={(rawFarmer) => {
                        closeFarmerDrawer();
                        handleEditFarmer(rawFarmer);
                    }}
                    onInspectBatch={(batch) => {
                        closeFarmerDrawer();
                        handleViewBatch(batch);
                    }}
                    onNavigateTab={(tab) => setActiveTab(tab)}
                />
        </AdminLayout>
    );
};

const TooltipWrapper = ({ children, text }: { children: React.ReactNode, text: string }) => (
    <div title={text} className="cursor-help">{children}</div>
);

export default AdminDashboard;
