import { useState, useEffect, useMemo, useCallback } from 'react';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { adminService } from '@/services/adminService';
import { supabaseCEBA, supabaseShop } from '@/lib/supabase';
import { toast } from 'sonner';
import {
    AlertCircle,
    Briefcase,
    Building2,
    Calendar,
    CheckCircle2,
    Download,
    Edit,
    ExternalLink,
    Eye,
    FileText,
    Globe,
    Inbox,
    Loader2,
    Mail,
    MapPin,
    Phone,
    Plus,
    RefreshCw,
    Trash2,
    Users,
} from 'lucide-react';
import {
    ADMIN_CARD_CLASS,
    ADMIN_DANGER_BTN_CLASS,
    ADMIN_INPUT_CLASS,
    ADMIN_PRIMARY_BTN_CLASS,
    ADMIN_SECONDARY_BTN_CLASS,
    AdminEmptyState,
    AdminKpiCard,
    AdminSearchToolbar,
    AdminSectionHeader,
    downloadCsvFile,
    getAdminStatusBadgeClass,
} from '@/components/admin/AdminUiPrimitives';
import { safeFormatDate, safeFormatDateTime } from '@/lib/adminFarmerLinkage';
import { cn } from '@/lib/utils';

type SubTab = 'applications' | 'jobs';
type AppFilter = 'all' | 'new' | 'reviewing' | 'shortlisted' | 'hired' | 'rejected';
type JobFilter = 'all' | 'active' | 'closed';

interface JobRecord {
    id: string;
    title: string;
    location: string;
    type: string;
    department: string;
    description_html?: string;
    is_active: boolean;
    created_at?: string;
}

interface ApplicationRecord {
    id: string;
    job_id?: string | null;
    job_title?: string | null;
    jobs?: { title?: string } | null;
    full_name: string;
    email: string;
    phone?: string | null;
    linkedin_url?: string | null;
    portfolio_url?: string | null;
    cover_letter?: string | null;
    resume_url?: string | null;
    resume_filename?: string | null;
    experience_years?: number | null;
    status: string;
    created_at?: string;
}

interface JobFormState {
    title: string;
    location: string;
    type: string;
    department: string;
    description_html: string;
    is_active: boolean;
}

const EMPTY_JOB_FORM: JobFormState = {
    title: '',
    location: '',
    type: 'full_time',
    department: '',
    description_html: '',
    is_active: true,
};

const JOB_TYPE_LABELS: Record<string, string> = {
    full_time: 'Full-time',
    part_time: 'Part-time',
    contract: 'Contract',
    internship: 'Internship',
};

const APPLICATION_STATUS_OPTIONS = [
    { value: 'new', label: 'New' },
    { value: 'reviewing', label: 'Reviewing' },
    { value: 'shortlisted', label: 'Shortlisted' },
    { value: 'interviewed', label: 'Interviewed' },
    { value: 'hired', label: 'Hired' },
    { value: 'rejected', label: 'Rejected' },
];

function normalizeAppStatusGroup(status?: string): Exclude<AppFilter, 'all'> {
    const s = String(status || 'new').toLowerCase().trim();
    if (s === 'new' || s === 'applied' || s === 'pending') return 'new';
    if (s === 'reviewing' || s === 'in_review') return 'reviewing';
    if (s === 'shortlisted' || s === 'interview' || s === 'interviewed') return 'shortlisted';
    if (s === 'hired' || s === 'approved') return 'hired';
    if (s === 'rejected' || s === 'declined') return 'rejected';
    return 'new';
}

function formatStatusLabel(status?: string): string {
    const s = String(status || 'new').toLowerCase().trim();
    if (s === 'applied') return 'New';
    return s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatExternalHref(url?: string | null): string | null {
    if (!url) return null;
    const trimmed = url.trim();
    if (!trimmed) return null;
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    return `https://${trimmed}`;
}

function extractResumePath(rawUrl: string): string {
    const trimmed = rawUrl.trim();
    const marker = '/resumes/';
    const idx = trimmed.indexOf(marker);
    if (idx !== -1) {
        return decodeURIComponent(trimmed.slice(idx + marker.length).split('?')[0]);
    }
    const parts = trimmed.split('?')[0].split('/');
    return decodeURIComponent(parts[parts.length - 1] || trimmed);
}

export function RecruitmentTab() {
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [jobs, setJobs] = useState<JobRecord[]>([]);
    const [applications, setApplications] = useState<ApplicationRecord[]>([]);
    const [activeSubTab, setActiveSubTab] = useState<SubTab>('applications');

    // Search & filter states
    const [appSearch, setAppSearch] = useState('');
    const [appFilter, setAppFilter] = useState<AppFilter>('all');
    const [jobSearch, setJobSearch] = useState('');
    const [jobFilter, setJobFilter] = useState<JobFilter>('all');

    // Job Modal State
    const [isJobModalOpen, setIsJobModalOpen] = useState(false);
    const [editingJob, setEditingJob] = useState<JobRecord | null>(null);
    const [jobForm, setJobForm] = useState<JobFormState>(EMPTY_JOB_FORM);
    const [savingJob, setSavingJob] = useState(false);

    // Applicant Details Modal State
    const [selectedApp, setSelectedApp] = useState<ApplicationRecord | null>(null);
    const [updatingAppId, setUpdatingAppId] = useState<string | null>(null);
    const [downloadingCvId, setDownloadingCvId] = useState<string | null>(null);
    const [deletingAppId, setDeletingAppId] = useState<string | null>(null);

    const loadData = useCallback(async (showToast = false) => {
        setLoading(true);
        setError(null);
        try {
            const [jobsRes, appsRes] = await Promise.allSettled([
                adminService.getJobs(),
                adminService.getApplications(),
            ]);

            const errors: string[] = [];

            if (jobsRes.status === 'fulfilled') {
                setJobs(Array.isArray(jobsRes.value) ? (jobsRes.value as JobRecord[]) : []);
            } else {
                console.error('Failed to load jobs:', jobsRes.reason);
                errors.push('job listings');
            }

            if (appsRes.status === 'fulfilled') {
                const list = Array.isArray(appsRes.value)
                    ? (appsRes.value as ApplicationRecord[])
                    : [];
                setApplications(list);
                setSelectedApp((prev) =>
                    prev ? list.find((a) => a.id === prev.id) || null : null,
                );
            } else {
                console.error('Failed to load applications:', appsRes.reason);
                errors.push('applications');
            }

            if (errors.length > 0) {
                setError(`Unable to sync ${errors.join(' and ')} from the backend.`);
            } else if (showToast) {
                toast.success('Recruitment data synced');
            }
        } catch (err) {
            console.error('Failed to load recruitment data:', err);
            setError('Unable to sync recruitment data from the backend.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void loadData(false);
    }, [loadData]);

    const openCreateJobModal = () => {
        setEditingJob(null);
        setJobForm(EMPTY_JOB_FORM);
        setIsJobModalOpen(true);
    };

    const openEditJobModal = (job: JobRecord) => {
        setEditingJob(job);
        setJobForm({
            title: job.title || '',
            location: job.location || '',
            type: job.type || 'full_time',
            department: job.department || '',
            description_html: job.description_html || '',
            is_active: job.is_active !== false,
        });
        setIsJobModalOpen(true);
    };

    const handleSaveJob = async () => {
        if (!jobForm.title.trim()) {
            toast.error('Please enter a job title');
            return;
        }
        setSavingJob(true);
        try {
            const payload = {
                ...jobForm,
                title: jobForm.title.trim(),
                department: jobForm.department.trim(),
                location: jobForm.location.trim(),
            };
            if (editingJob) {
                await adminService.updateJob(editingJob.id, payload);
                toast.success('Job posting updated');
            } else {
                await adminService.createJob(payload);
                toast.success('Job posting created');
            }
            setIsJobModalOpen(false);
            setEditingJob(null);
            setJobForm(EMPTY_JOB_FORM);
            await loadData(false);
        } catch (err) {
            console.error('Failed to save job:', err);
            toast.error('Failed to save job posting');
        } finally {
            setSavingJob(false);
        }
    };

    const handleToggleJobActive = async (job: JobRecord) => {
        try {
            const nextState = !job.is_active;
            await adminService.updateJob(job.id, { is_active: nextState });
            setJobs((prev) =>
                prev.map((j) => (j.id === job.id ? { ...j, is_active: nextState } : j)),
            );
            toast.success(nextState ? 'Role reopened' : 'Role paused');
        } catch (err) {
            console.error('Failed to toggle job status:', err);
            toast.error('Failed to update role status');
        }
    };

    const handleDeleteJob = async (job: JobRecord) => {
        if (
            !confirm(
                `Delete "${job.title}"? This removes the posting and may affect linked application records.`,
            )
        ) {
            return;
        }
        try {
            await adminService.deleteJob(job.id);
            toast.success('Job posting deleted');
            await loadData(false);
        } catch (err) {
            console.error('Failed to delete job:', err);
            toast.error('Failed to delete job posting');
        }
    };

    const handleUpdateAppStatus = async (id: string, status: string) => {
        setUpdatingAppId(id);
        try {
            await adminService.updateApplicationStatus(id, status);
            setApplications((prev) =>
                prev.map((a) => (a.id === id ? { ...a, status } : a)),
            );
            setSelectedApp((prev) => (prev && prev.id === id ? { ...prev, status } : prev));
            toast.success(`Application marked as ${formatStatusLabel(status)}`);
        } catch (err) {
            console.error('Failed to update application status:', err);
            toast.error('Failed to update application status');
        } finally {
            setUpdatingAppId(null);
        }
    };

    const handleDeleteApplication = async (app: ApplicationRecord) => {
        if (!confirm(`Delete application from ${app.full_name}? This cannot be undone.`)) {
            return;
        }
        setDeletingAppId(app.id);
        try {
            const svc = adminService as unknown as {
                deleteApplication?: (appId: string) => Promise<unknown>;
            };
            if (typeof svc.deleteApplication === 'function') {
                await svc.deleteApplication(app.id);
            } else {
                const client = supabaseCEBA || supabaseShop;
                if (!client) throw new Error('Supabase client not initialized');
                const { error: delError } = await client
                    .from('job_applications')
                    .delete()
                    .eq('id', app.id);
                if (delError) throw delError;
            }
            setApplications((prev) => prev.filter((a) => a.id !== app.id));
            setSelectedApp((prev) => (prev && prev.id === app.id ? null : prev));
            toast.success('Application deleted');
        } catch (err) {
            console.error('Failed to delete application:', err);
            toast.error('Failed to delete application');
        } finally {
            setDeletingAppId(null);
        }
    };

    const handleViewCV = async (app: ApplicationRecord) => {
        const rawSource = app.resume_url || app.resume_filename;
        if (!rawSource) {
            toast.info('No resume attached to this application');
            return;
        }
        setDownloadingCvId(app.id);
        try {
            const filePath = extractResumePath(rawSource);
            const signedUrl = await adminService.getResumeSignedUrl(filePath);
            window.open(signedUrl, '_blank', 'noopener,noreferrer');
        } catch (err) {
            console.error('Failed to generate signed URL:', err);
            if (app.resume_url && /^https?:\/\//i.test(app.resume_url)) {
                window.open(app.resume_url, '_blank', 'noopener,noreferrer');
            } else {
                toast.error('Could not generate resume download link');
            }
        } finally {
            setDownloadingCvId(null);
        }
    };

    const stats = useMemo(() => {
        const openRoles = jobs.filter((j) => j.is_active !== false).length;
        const closedRoles = jobs.length - openRoles;
        const counts = {
            new: 0,
            reviewing: 0,
            shortlisted: 0,
            hired: 0,
            rejected: 0,
        };
        for (const app of applications) {
            counts[normalizeAppStatusGroup(app.status)] += 1;
        }
        return {
            openRoles,
            closedRoles,
            totalApps: applications.length,
            newApps: counts.new,
            reviewingApps: counts.reviewing,
            shortlistedApps: counts.shortlisted,
            hiredApps: counts.hired,
            rejectedApps: counts.rejected,
            shortlistedOrHired: counts.shortlisted + counts.hired,
        };
    }, [jobs, applications]);

    const applicantCountByJobId = useMemo(() => {
        const map = new Map<string, number>();
        for (const app of applications) {
            if (app.job_id) {
                map.set(app.job_id, (map.get(app.job_id) || 0) + 1);
            }
        }
        return map;
    }, [applications]);

    const filteredApplications = useMemo(() => {
        const q = appSearch.trim().toLowerCase();
        return applications.filter((app) => {
            const group = normalizeAppStatusGroup(app.status);
            if (appFilter !== 'all' && group !== appFilter) return false;
            if (!q) return true;
            const roleTitle = app.jobs?.title || app.job_title || '';
            const haystack = [
                app.full_name,
                app.email,
                app.phone,
                roleTitle,
                app.status,
                app.cover_letter,
            ]
                .filter(Boolean)
                .join(' ')
                .toLowerCase();
            return haystack.includes(q);
        });
    }, [applications, appSearch, appFilter]);

    const filteredJobs = useMemo(() => {
        const q = jobSearch.trim().toLowerCase();
        return jobs.filter((job) => {
            const isOpen = job.is_active !== false;
            if (jobFilter === 'active' && !isOpen) return false;
            if (jobFilter === 'closed' && isOpen) return false;
            if (!q) return true;
            const haystack = [job.title, job.department, job.location, job.type]
                .filter(Boolean)
                .join(' ')
                .toLowerCase();
            return haystack.includes(q);
        });
    }, [jobs, jobSearch, jobFilter]);

    const appFilterOptions = useMemo(
        () => [
            { id: 'all', label: 'All', count: stats.totalApps },
            { id: 'new', label: 'New', count: stats.newApps },
            { id: 'reviewing', label: 'Reviewing', count: stats.reviewingApps },
            { id: 'shortlisted', label: 'Shortlisted', count: stats.shortlistedApps },
            { id: 'hired', label: 'Hired', count: stats.hiredApps },
            { id: 'rejected', label: 'Rejected', count: stats.rejectedApps },
        ],
        [stats],
    );

    const jobFilterOptions = useMemo(
        () => [
            { id: 'all', label: 'All', count: jobs.length },
            { id: 'active', label: 'Open', count: stats.openRoles },
            { id: 'closed', label: 'Closed', count: stats.closedRoles },
        ],
        [jobs.length, stats.openRoles, stats.closedRoles],
    );

    const handleExportCsv = () => {
        const dateTag = new Date().toISOString().slice(0, 10);
        if (activeSubTab === 'applications') {
            if (filteredApplications.length === 0) {
                toast.info('No applications to export');
                return;
            }
            downloadCsvFile(
                `beeyield-applications-${dateTag}.csv`,
                ['Applicant Name', 'Email', 'Phone', 'Role', 'Status', 'LinkedIn', 'Submitted'],
                filteredApplications.map((a) => [
                    a.full_name,
                    a.email,
                    a.phone || '',
                    a.jobs?.title || a.job_title || 'General Application',
                    formatStatusLabel(a.status),
                    a.linkedin_url || '',
                    a.created_at || '',
                ]),
            );
            toast.success(`Exported ${filteredApplications.length} applications`);
        } else {
            if (filteredJobs.length === 0) {
                toast.info('No job postings to export');
                return;
            }
            downloadCsvFile(
                `beeyield-jobs-${dateTag}.csv`,
                ['Title', 'Department', 'Location', 'Type', 'Status', 'Applicants', 'Created'],
                filteredJobs.map((j) => [
                    j.title,
                    j.department || '',
                    j.location || '',
                    JOB_TYPE_LABELS[j.type] || j.type,
                    j.is_active !== false ? 'Open' : 'Closed',
                    applicantCountByJobId.get(j.id) || 0,
                    j.created_at || '',
                ]),
            );
            toast.success(`Exported ${filteredJobs.length} job postings`);
        }
    };

    const hasAppFilters = Boolean(appSearch.trim()) || appFilter !== 'all';
    const hasJobFilters = Boolean(jobSearch.trim()) || jobFilter !== 'all';

    return (
        <div className="space-y-6 animate-in fade-in duration-300">
            <AdminSectionHeader
                icon={Briefcase}
                title="Recruitment"
                subtitle="Manage open roles, review applicants, and track hiring progress."
                badge={`${stats.openRoles} open · ${stats.totalApps} applicants`}
                onRefresh={() => void loadData(true)}
                refreshing={loading}
                actions={
                    <>
                        <button
                            type="button"
                            onClick={handleExportCsv}
                            className={ADMIN_SECONDARY_BTN_CLASS}
                        >
                            <Download className="w-3.5 h-3.5" />
                            <span>Export CSV</span>
                        </button>
                        <button
                            type="button"
                            onClick={openCreateJobModal}
                            className={ADMIN_PRIMARY_BTN_CLASS}
                        >
                            <Plus className="w-4 h-4" />
                            <span>Post Job</span>
                        </button>
                    </>
                }
            />

            {error && (
                <div
                    className={cn(
                        ADMIN_CARD_CLASS,
                        'p-4 border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3',
                    )}
                >
                    <div className="flex items-start gap-3">
                        <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                        <div>
                            <p className="text-sm font-semibold text-rose-900 dark:text-rose-200">
                                Failed to sync recruitment data
                            </p>
                            <p className="text-xs text-rose-700/80 dark:text-rose-300/80 mt-0.5">
                                {error}
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={() => void loadData(true)}
                        disabled={loading}
                        className={ADMIN_SECONDARY_BTN_CLASS}
                    >
                        <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} />
                        <span>Sync</span>
                    </button>
                </div>
            )}

            {/* KPI Strip */}
            <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
                <AdminKpiCard
                    label="Open Roles"
                    value={stats.openRoles}
                    hint={`${jobs.length} total listings · ${stats.closedRoles} paused`}
                    icon={Briefcase}
                    tone="emerald"
                    onClick={() => {
                        setActiveSubTab('jobs');
                        setJobFilter('active');
                    }}
                />
                <AdminKpiCard
                    label="Total Applications"
                    value={stats.totalApps}
                    hint={`${stats.reviewingApps} currently in review`}
                    icon={Users}
                    tone="neutral"
                    onClick={() => {
                        setActiveSubTab('applications');
                        setAppFilter('all');
                    }}
                />
                <AdminKpiCard
                    label="New Applications"
                    value={stats.newApps}
                    hint="Awaiting initial screening"
                    icon={Inbox}
                    tone="amber"
                    onClick={() => {
                        setActiveSubTab('applications');
                        setAppFilter('new');
                    }}
                />
                <AdminKpiCard
                    label="Shortlisted / Hired"
                    value={stats.shortlistedOrHired}
                    hint={`${stats.shortlistedApps} shortlisted · ${stats.hiredApps} hired`}
                    icon={CheckCircle2}
                    tone="sky"
                    onClick={() => {
                        setActiveSubTab('applications');
                        setAppFilter(stats.shortlistedApps > 0 ? 'shortlisted' : 'hired');
                    }}
                />
            </div>

            {/* Sub-tab Switcher */}
            <div className="inline-flex items-center p-1 rounded-xl bg-stone-100/90 dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800">
                <button
                    type="button"
                    onClick={() => setActiveSubTab('applications')}
                    className={cn(
                        'inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer',
                        activeSubTab === 'applications'
                            ? 'bg-white dark:bg-[#1C1917] text-stone-900 dark:text-stone-100 shadow-xs border border-stone-200/70 dark:border-stone-700'
                            : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200',
                    )}
                >
                    <Users className="w-3.5 h-3.5" />
                    <span>Applications</span>
                    <span
                        className={cn(
                            'px-1.5 py-0.5 rounded-full text-[11px] tabular-nums',
                            activeSubTab === 'applications'
                                ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                : 'bg-stone-200/70 dark:bg-stone-800 text-stone-600 dark:text-stone-400',
                        )}
                    >
                        {applications.length}
                    </span>
                </button>
                <button
                    type="button"
                    onClick={() => setActiveSubTab('jobs')}
                    className={cn(
                        'inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer',
                        activeSubTab === 'jobs'
                            ? 'bg-white dark:bg-[#1C1917] text-stone-900 dark:text-stone-100 shadow-xs border border-stone-200/70 dark:border-stone-700'
                            : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200',
                    )}
                >
                    <Briefcase className="w-3.5 h-3.5" />
                    <span>Job Postings</span>
                    <span
                        className={cn(
                            'px-1.5 py-0.5 rounded-full text-[11px] tabular-nums',
                            activeSubTab === 'jobs'
                                ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                : 'bg-stone-200/70 dark:bg-stone-800 text-stone-600 dark:text-stone-400',
                        )}
                    >
                        {jobs.length}
                    </span>
                </button>
            </div>

            {/* APPLICATIONS VIEW */}
            {activeSubTab === 'applications' && (
                <div className="space-y-4">
                    <AdminSearchToolbar
                        query={appSearch}
                        onQueryChange={setAppSearch}
                        placeholder="Search applicants by name, email, role, or notes..."
                        filters={appFilterOptions}
                        activeFilter={appFilter}
                        onFilterChange={(id) => setAppFilter(id as AppFilter)}
                        rightSlot={
                            <span className="text-xs text-stone-500 dark:text-stone-400 tabular-nums px-1">
                                Showing {filteredApplications.length} of {applications.length}
                            </span>
                        }
                    />

                    <div className={cn(ADMIN_CARD_CLASS, 'overflow-hidden')}>
                        <div className="overflow-x-auto">
                            <Table>
                                <TableHeader>
                                    <TableRow className="bg-stone-50/90 dark:bg-stone-900/60 border-b border-stone-200/80 dark:border-stone-800 hover:bg-stone-50/90 dark:hover:bg-stone-900/60">
                                        <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                                            Applicant
                                        </TableHead>
                                        <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                                            Role
                                        </TableHead>
                                        <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                                            Status
                                        </TableHead>
                                        <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                                            Documents &amp; Links
                                        </TableHead>
                                        <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                                            Submitted
                                        </TableHead>
                                        <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400 text-right">
                                            Actions
                                        </TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {loading && applications.length === 0 ? (
                                        Array.from({ length: 5 }).map((_, idx) => (
                                            <TableRow
                                                key={`app-skeleton-${idx}`}
                                                className="border-b border-stone-100 dark:border-stone-800/70"
                                            >
                                                <TableCell className="px-4 py-3.5">
                                                    <div className="h-4 w-36 rounded-md bg-stone-200/70 dark:bg-stone-800 animate-pulse" />
                                                    <div className="h-3 w-44 mt-1.5 rounded-md bg-stone-200/60 dark:bg-stone-800/70 animate-pulse" />
                                                </TableCell>
                                                <TableCell className="px-4 py-3.5">
                                                    <div className="h-6 w-32 rounded-lg bg-stone-200/70 dark:bg-stone-800 animate-pulse" />
                                                </TableCell>
                                                <TableCell className="px-4 py-3.5">
                                                    <div className="h-6 w-20 rounded-full bg-stone-200/70 dark:bg-stone-800 animate-pulse" />
                                                </TableCell>
                                                <TableCell className="px-4 py-3.5">
                                                    <div className="h-7 w-24 rounded-lg bg-stone-200/70 dark:bg-stone-800 animate-pulse" />
                                                </TableCell>
                                                <TableCell className="px-4 py-3.5">
                                                    <div className="h-4 w-24 rounded-md bg-stone-200/70 dark:bg-stone-800 animate-pulse" />
                                                </TableCell>
                                                <TableCell className="px-4 py-3.5 text-right">
                                                    <div className="h-8 w-36 ml-auto rounded-lg bg-stone-200/70 dark:bg-stone-800 animate-pulse" />
                                                </TableCell>
                                            </TableRow>
                                        ))
                                    ) : filteredApplications.length === 0 ? (
                                        <TableRow className="hover:bg-transparent">
                                            <TableCell colSpan={6} className="p-0">
                                                <AdminEmptyState
                                                    icon={Users}
                                                    title={
                                                        hasAppFilters
                                                            ? 'No matching applications'
                                                            : 'No applications received yet'
                                                    }
                                                    description={
                                                        hasAppFilters
                                                            ? 'Try clearing your search or selecting another status filter.'
                                                            : 'Incoming career applications will appear here as candidates apply.'
                                                    }
                                                    action={
                                                        hasAppFilters ? (
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    setAppSearch('');
                                                                    setAppFilter('all');
                                                                }}
                                                                className={ADMIN_SECONDARY_BTN_CLASS}
                                                            >
                                                                Clear filters
                                                            </button>
                                                        ) : (
                                                            <button
                                                                type="button"
                                                                onClick={() => void loadData(true)}
                                                                className={ADMIN_SECONDARY_BTN_CLASS}
                                                            >
                                                                <RefreshCw className="w-3.5 h-3.5" />
                                                                <span>Sync</span>
                                                            </button>
                                                        )
                                                    }
                                                />
                                            </TableCell>
                                        </TableRow>
                                    ) : (
                                        filteredApplications.map((app) => {
                                            const roleTitle =
                                                app.jobs?.title ||
                                                app.job_title ||
                                                'General Application';
                                            const linkedinHref = formatExternalHref(app.linkedin_url);
                                            const hasResume = Boolean(
                                                app.resume_url || app.resume_filename,
                                            );
                                            const normalizedSelectStatus =
                                                String(app.status || 'new').toLowerCase() === 'applied'
                                                    ? 'new'
                                                    : String(app.status || 'new').toLowerCase();

                                            return (
                                                <TableRow
                                                    key={app.id}
                                                    className="border-b border-stone-100 dark:border-stone-800/70 last:border-0 hover:bg-stone-50/80 dark:hover:bg-stone-900/40 transition-colors"
                                                >
                                                    <TableCell className="px-4 py-3.5">
                                                        <button
                                                            type="button"
                                                            onClick={() => setSelectedApp(app)}
                                                            className="text-left group cursor-pointer"
                                                        >
                                                            <div className="text-xs font-semibold text-stone-900 dark:text-stone-100 group-hover:text-emerald-700 dark:group-hover:text-emerald-400 transition-colors">
                                                                {app.full_name}
                                                            </div>
                                                            <div className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5 truncate max-w-[220px]">
                                                                {app.email}
                                                            </div>
                                                            {app.phone && (
                                                                <div className="text-[11px] text-stone-400 dark:text-stone-500 font-mono mt-0.5">
                                                                    {app.phone}
                                                                </div>
                                                            )}
                                                        </button>
                                                    </TableCell>
                                                    <TableCell className="px-4 py-3.5">
                                                        <span className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 bg-stone-100/90 dark:bg-stone-800/80 border border-stone-200/80 dark:border-stone-700 text-xs font-medium text-stone-700 dark:text-stone-200">
                                                            <Building2 className="w-3 h-3 text-stone-400 shrink-0" />
                                                            <span className="truncate max-w-[180px]">
                                                                {roleTitle}
                                                            </span>
                                                        </span>
                                                    </TableCell>
                                                    <TableCell className="px-4 py-3.5">
                                                        <span
                                                            className={cn(
                                                                'inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold border',
                                                                getAdminStatusBadgeClass(
                                                                    normalizeAppStatusGroup(app.status),
                                                                ),
                                                            )}
                                                        >
                                                            {formatStatusLabel(app.status)}
                                                        </span>
                                                    </TableCell>
                                                    <TableCell className="px-4 py-3.5">
                                                        <div className="flex items-center gap-2 flex-wrap">
                                                            {hasResume ? (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => void handleViewCV(app)}
                                                                    disabled={downloadingCvId === app.id}
                                                                    className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 hover:bg-emerald-50 dark:hover:bg-emerald-500/15 hover:border-emerald-300 dark:hover:border-emerald-500/40 text-stone-700 dark:text-stone-200 hover:text-emerald-700 dark:hover:text-emerald-300 text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-50"
                                                                >
                                                                    {downloadingCvId === app.id ? (
                                                                        <Loader2 className="w-3 h-3 animate-spin" />
                                                                    ) : (
                                                                        <Download className="w-3 h-3" />
                                                                    )}
                                                                    <span>Resume</span>
                                                                </button>
                                                            ) : (
                                                                <span className="text-[11px] text-stone-400 dark:text-stone-500">
                                                                    No CV
                                                                </span>
                                                            )}
                                                            {linkedinHref && (
                                                                <a
                                                                    href={linkedinHref}
                                                                    target="_blank"
                                                                    rel="noopener noreferrer"
                                                                    className="inline-flex items-center gap-1 h-7 px-2 rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 hover:bg-sky-50 dark:hover:bg-sky-500/15 hover:text-sky-700 dark:hover:text-sky-300 text-stone-600 dark:text-stone-300 text-[11px] font-medium transition-colors"
                                                                >
                                                                    <ExternalLink className="w-3 h-3" />
                                                                    <span>LinkedIn</span>
                                                                </a>
                                                            )}
                                                        </div>
                                                    </TableCell>
                                                    <TableCell className="px-4 py-3.5 text-xs text-stone-500 dark:text-stone-400 tabular-nums whitespace-nowrap">
                                                        {safeFormatDate(app.created_at)}
                                                    </TableCell>
                                                    <TableCell className="px-4 py-3.5">
                                                        <div className="flex items-center justify-end gap-2">
                                                            <button
                                                                type="button"
                                                                onClick={() => setSelectedApp(app)}
                                                                title="Review applicant details"
                                                                className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-600 dark:text-stone-300 transition-colors cursor-pointer"
                                                            >
                                                                <Eye className="w-3.5 h-3.5" />
                                                            </button>
                                                            <Select
                                                                value={normalizedSelectStatus}
                                                                onValueChange={(val) =>
                                                                    void handleUpdateAppStatus(app.id, val)
                                                                }
                                                                disabled={updatingAppId === app.id}
                                                            >
                                                                <SelectTrigger className="w-[128px] h-8 rounded-lg border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 text-xs font-medium text-stone-800 dark:text-stone-200">
                                                                    <SelectValue placeholder="Status" />
                                                                </SelectTrigger>
                                                                <SelectContent className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141210]">
                                                                    {APPLICATION_STATUS_OPTIONS.map(
                                                                        (opt) => (
                                                                            <SelectItem
                                                                                key={opt.value}
                                                                                value={opt.value}
                                                                                className="text-xs font-medium"
                                                                            >
                                                                                {opt.label}
                                                                            </SelectItem>
                                                                        ),
                                                                    )}
                                                                </SelectContent>
                                                            </Select>
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    void handleDeleteApplication(app)
                                                                }
                                                                disabled={deletingAppId === app.id}
                                                                title="Delete application"
                                                                className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:border-rose-200 dark:hover:border-rose-900/60 text-stone-500 hover:text-rose-600 dark:text-stone-400 dark:hover:text-rose-400 transition-colors cursor-pointer disabled:opacity-50"
                                                            >
                                                                {deletingAppId === app.id ? (
                                                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                                                ) : (
                                                                    <Trash2 className="w-3.5 h-3.5" />
                                                                )}
                                                            </button>
                                                        </div>
                                                    </TableCell>
                                                </TableRow>
                                            );
                                        })
                                    )}
                                </TableBody>
                            </Table>
                        </div>
                    </div>
                </div>
            )}

            {/* JOB POSTINGS VIEW */}
            {activeSubTab === 'jobs' && (
                <div className="space-y-4">
                    <AdminSearchToolbar
                        query={jobSearch}
                        onQueryChange={setJobSearch}
                        placeholder="Search roles by title, department, or location..."
                        filters={jobFilterOptions}
                        activeFilter={jobFilter}
                        onFilterChange={(id) => setJobFilter(id as JobFilter)}
                        rightSlot={
                            <span className="text-xs text-stone-500 dark:text-stone-400 tabular-nums px-1">
                                Showing {filteredJobs.length} of {jobs.length}
                            </span>
                        }
                    />

                    {loading && jobs.length === 0 ? (
                        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                            {Array.from({ length: 3 }).map((_, idx) => (
                                <div
                                    key={`job-skeleton-${idx}`}
                                    className={cn(ADMIN_CARD_CLASS, 'p-5 space-y-4')}
                                >
                                    <div className="flex justify-between">
                                        <div className="h-5 w-16 rounded-full bg-stone-200/70 dark:bg-stone-800 animate-pulse" />
                                        <div className="h-7 w-16 rounded-lg bg-stone-200/70 dark:bg-stone-800 animate-pulse" />
                                    </div>
                                    <div className="space-y-2">
                                        <div className="h-5 w-3/4 rounded-md bg-stone-200/70 dark:bg-stone-800 animate-pulse" />
                                        <div className="h-3.5 w-1/2 rounded-md bg-stone-200/60 dark:bg-stone-800/70 animate-pulse" />
                                    </div>
                                    <div className="h-8 w-full rounded-lg bg-stone-200/60 dark:bg-stone-800/70 animate-pulse" />
                                </div>
                            ))}
                        </div>
                    ) : filteredJobs.length === 0 ? (
                        <div className={ADMIN_CARD_CLASS}>
                            <AdminEmptyState
                                icon={Briefcase}
                                title={
                                    hasJobFilters
                                        ? 'No matching job postings'
                                        : 'No job postings yet'
                                }
                                description={
                                    hasJobFilters
                                        ? 'Try adjusting your search or filter selection.'
                                        : 'Create your first role to start receiving candidate applications.'
                                }
                                action={
                                    hasJobFilters ? (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setJobSearch('');
                                                setJobFilter('all');
                                            }}
                                            className={ADMIN_SECONDARY_BTN_CLASS}
                                        >
                                            Clear filters
                                        </button>
                                    ) : (
                                        <button
                                            type="button"
                                            onClick={openCreateJobModal}
                                            className={ADMIN_PRIMARY_BTN_CLASS}
                                        >
                                            <Plus className="w-4 h-4" />
                                            <span>Post Job</span>
                                        </button>
                                    )
                                }
                            />
                        </div>
                    ) : (
                        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                            {filteredJobs.map((job) => {
                                const isOpen = job.is_active !== false;
                                const appCount = applicantCountByJobId.get(job.id) || 0;

                                return (
                                    <div
                                        key={job.id}
                                        className={cn(
                                            ADMIN_CARD_CLASS,
                                            'p-5 flex flex-col justify-between gap-4 transition-all hover:border-stone-300 dark:hover:border-stone-700',
                                            !isOpen && 'opacity-75',
                                        )}
                                    >
                                        <div className="space-y-3">
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <span
                                                        className={cn(
                                                            'inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold border',
                                                            getAdminStatusBadgeClass(
                                                                isOpen ? 'active' : 'inactive',
                                                            ),
                                                        )}
                                                    >
                                                        {isOpen ? 'Open' : 'Paused'}
                                                    </span>
                                                    <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 border border-stone-200/80 dark:border-stone-700 tabular-nums">
                                                        <Users className="w-3 h-3" />
                                                        {appCount}{' '}
                                                        {appCount === 1 ? 'applicant' : 'applicants'}
                                                    </span>
                                                </div>
                                                <div className="flex items-center gap-1 shrink-0">
                                                    <button
                                                        type="button"
                                                        onClick={() => openEditJobModal(job)}
                                                        title="Edit job posting"
                                                        className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-600 dark:text-stone-300 transition-colors cursor-pointer"
                                                    >
                                                        <Edit className="w-3.5 h-3.5" />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => void handleDeleteJob(job)}
                                                        title="Delete job posting"
                                                        className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:border-rose-200 dark:hover:border-rose-900/60 text-stone-500 hover:text-rose-600 dark:text-stone-400 dark:hover:text-rose-400 transition-colors cursor-pointer"
                                                    >
                                                        <Trash2 className="w-3.5 h-3.5" />
                                                    </button>
                                                </div>
                                            </div>

                                            <div>
                                                <h3 className="text-base font-bold text-stone-900 dark:text-stone-100 leading-snug">
                                                    {job.title}
                                                </h3>
                                                <div className="flex items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400 mt-1">
                                                    <Calendar className="w-3.5 h-3.5 shrink-0" />
                                                    <span>
                                                        Posted {safeFormatDate(job.created_at)}
                                                    </span>
                                                </div>
                                            </div>

                                            <div className="flex flex-wrap gap-1.5">
                                                {job.department && (
                                                    <span className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-medium bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border border-stone-200/80 dark:border-stone-700">
                                                        <Building2 className="w-3 h-3 text-stone-400" />
                                                        {job.department}
                                                    </span>
                                                )}
                                                <span className="inline-flex items-center rounded-lg px-2 py-0.5 text-[11px] font-medium bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border border-stone-200/80 dark:border-stone-700">
                                                    {JOB_TYPE_LABELS[job.type] ||
                                                        String(job.type || 'Full-time').replace(
                                                            /_/g,
                                                            ' ',
                                                        )}
                                                </span>
                                                {job.location && (
                                                    <span className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-medium bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border border-stone-200/80 dark:border-stone-700">
                                                        <MapPin className="w-3 h-3 text-stone-400" />
                                                        {job.location}
                                                    </span>
                                                )}
                                            </div>
                                        </div>

                                        <div className="pt-3 border-t border-stone-100 dark:border-stone-800/80 flex items-center justify-between gap-2">
                                            <button
                                                type="button"
                                                onClick={() => void handleToggleJobActive(job)}
                                                className="text-xs font-medium text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 transition-colors cursor-pointer"
                                            >
                                                {isOpen ? 'Pause listing' : 'Reopen listing'}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setAppSearch(job.title);
                                                    setAppFilter('all');
                                                    setActiveSubTab('applications');
                                                }}
                                                className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                                            >
                                                View applicants →
                                            </button>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            )}

            {/* CREATE / EDIT JOB MODAL */}
            <Dialog open={isJobModalOpen} onOpenChange={setIsJobModalOpen}>
                <DialogContent className="max-w-2xl bg-white dark:bg-[#141210] border border-stone-200 dark:border-stone-800 rounded-2xl shadow-xl p-0 overflow-hidden">
                    <div className="p-6 sm:p-7 space-y-6 max-h-[88vh] overflow-y-auto">
                        <DialogHeader className="space-y-1.5 text-left">
                            <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200/70 dark:border-emerald-500/30 flex items-center justify-center text-emerald-700 dark:text-emerald-400 shrink-0">
                                    <Briefcase className="w-5 h-5" />
                                </div>
                                <div>
                                    <DialogTitle className="text-lg font-bold tracking-tight text-stone-900 dark:text-stone-100">
                                        {editingJob ? 'Edit Job Posting' : 'Create Job Posting'}
                                    </DialogTitle>
                                    <DialogDescription className="text-xs text-stone-500 dark:text-stone-400">
                                        Configure role details, employment type, and public visibility.
                                    </DialogDescription>
                                </div>
                            </div>
                        </DialogHeader>

                        <div className="space-y-4">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div className="space-y-1.5">
                                    <Label
                                        htmlFor="job-title"
                                        className="text-xs font-semibold text-stone-700 dark:text-stone-300"
                                    >
                                        Job Title <span className="text-rose-500">*</span>
                                    </Label>
                                    <input
                                        id="job-title"
                                        type="text"
                                        placeholder="e.g. Senior Beekeeper"
                                        className={ADMIN_INPUT_CLASS}
                                        value={jobForm.title}
                                        onChange={(e) =>
                                            setJobForm({ ...jobForm, title: e.target.value })
                                        }
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <Label
                                        htmlFor="job-department"
                                        className="text-xs font-semibold text-stone-700 dark:text-stone-300"
                                    >
                                        Department
                                    </Label>
                                    <input
                                        id="job-department"
                                        type="text"
                                        placeholder="e.g. Field Operations"
                                        className={ADMIN_INPUT_CLASS}
                                        value={jobForm.department}
                                        onChange={(e) =>
                                            setJobForm({ ...jobForm, department: e.target.value })
                                        }
                                    />
                                </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div className="space-y-1.5">
                                    <Label
                                        htmlFor="job-location"
                                        className="text-xs font-semibold text-stone-700 dark:text-stone-300"
                                    >
                                        Location
                                    </Label>
                                    <input
                                        id="job-location"
                                        type="text"
                                        placeholder="e.g. Nairobi, Kenya (Hybrid)"
                                        className={ADMIN_INPUT_CLASS}
                                        value={jobForm.location}
                                        onChange={(e) =>
                                            setJobForm({ ...jobForm, location: e.target.value })
                                        }
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <Label className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                                        Employment Type
                                    </Label>
                                    <Select
                                        value={jobForm.type}
                                        onValueChange={(val) =>
                                            setJobForm({ ...jobForm, type: val })
                                        }
                                    >
                                        <SelectTrigger className="h-10 rounded-xl border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900/90 text-sm text-stone-900 dark:text-stone-100">
                                            <SelectValue placeholder="Select employment type" />
                                        </SelectTrigger>
                                        <SelectContent className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141210]">
                                            <SelectItem value="full_time">Full-time</SelectItem>
                                            <SelectItem value="part_time">Part-time</SelectItem>
                                            <SelectItem value="contract">Contract</SelectItem>
                                            <SelectItem value="internship">Internship</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                            </div>

                            <div className="space-y-1.5">
                                <Label
                                    htmlFor="job-description"
                                    className="text-xs font-semibold text-stone-700 dark:text-stone-300"
                                >
                                    Role Description (HTML or plain text)
                                </Label>
                                <Textarea
                                    id="job-description"
                                    placeholder="<h3>Responsibilities</h3><ul><li>Manage apiary health inspections...</li></ul>"
                                    className="min-h-[160px] rounded-xl border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900/90 font-mono text-xs text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus-visible:ring-emerald-600/20 focus-visible:border-emerald-600 p-3.5"
                                    value={jobForm.description_html}
                                    onChange={(e) =>
                                        setJobForm({
                                            ...jobForm,
                                            description_html: e.target.value,
                                        })
                                    }
                                />
                            </div>

                            <label
                                htmlFor="job-active-modal"
                                className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-stone-50 dark:bg-stone-900/70 border border-stone-200/80 dark:border-stone-800 cursor-pointer"
                            >
                                <div>
                                    <div className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                                        Publish on Careers Page
                                    </div>
                                    <div className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
                                        When enabled, candidates can view and apply for this role.
                                    </div>
                                </div>
                                <input
                                    type="checkbox"
                                    id="job-active-modal"
                                    checked={jobForm.is_active}
                                    onChange={(e) =>
                                        setJobForm({ ...jobForm, is_active: e.target.checked })
                                    }
                                    className="h-4 w-4 rounded accent-emerald-600 cursor-pointer"
                                />
                            </label>
                        </div>

                        <DialogFooter className="pt-2 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
                            <button
                                type="button"
                                onClick={() => setIsJobModalOpen(false)}
                                disabled={savingJob}
                                className={ADMIN_SECONDARY_BTN_CLASS}
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                onClick={() => void handleSaveJob()}
                                disabled={savingJob}
                                className={ADMIN_PRIMARY_BTN_CLASS}
                            >
                                {savingJob && <Loader2 className="w-4 h-4 animate-spin" />}
                                <span>{editingJob ? 'Save Changes' : 'Publish Job'}</span>
                            </button>
                        </DialogFooter>
                    </div>
                </DialogContent>
            </Dialog>

            {/* APPLICANT REVIEW DETAILS MODAL */}
            <Dialog
                open={Boolean(selectedApp)}
                onOpenChange={(open) => {
                    if (!open) setSelectedApp(null);
                }}
            >
                <DialogContent className="max-w-2xl bg-white dark:bg-[#141210] border border-stone-200 dark:border-stone-800 rounded-2xl shadow-xl p-0 overflow-hidden">
                    {selectedApp && (
                        <div className="p-6 sm:p-7 space-y-6 max-h-[88vh] overflow-y-auto">
                            <DialogHeader className="text-left space-y-2">
                                <div className="flex items-start justify-between gap-4 pr-6">
                                    <div>
                                        <div className="flex items-center gap-2.5 flex-wrap">
                                            <DialogTitle className="text-xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
                                                {selectedApp.full_name}
                                            </DialogTitle>
                                            <span
                                                className={cn(
                                                    'inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold border',
                                                    getAdminStatusBadgeClass(
                                                        normalizeAppStatusGroup(selectedApp.status),
                                                    ),
                                                )}
                                            >
                                                {formatStatusLabel(selectedApp.status)}
                                            </span>
                                        </div>
                                        <DialogDescription className="text-xs text-stone-500 dark:text-stone-400 mt-1">
                                            Applied for{' '}
                                            <span className="font-semibold text-stone-800 dark:text-stone-200">
                                                {selectedApp.jobs?.title ||
                                                    selectedApp.job_title ||
                                                    'General Application'}
                                            </span>{' '}
                                            · {safeFormatDateTime(selectedApp.created_at)}
                                        </DialogDescription>
                                    </div>
                                </div>
                            </DialogHeader>

                            {/* Contact & Meta Grid */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <a
                                    href={`mailto:${selectedApp.email}`}
                                    className="flex items-center gap-2.5 p-3 rounded-xl bg-stone-50 dark:bg-stone-900/70 border border-stone-200/80 dark:border-stone-800 hover:border-emerald-500/40 transition-colors"
                                >
                                    <Mail className="w-4 h-4 text-stone-400 shrink-0" />
                                    <div className="min-w-0">
                                        <div className="text-[11px] text-stone-500 dark:text-stone-400">
                                            Email
                                        </div>
                                        <div className="text-xs font-semibold text-stone-900 dark:text-stone-100 truncate">
                                            {selectedApp.email}
                                        </div>
                                    </div>
                                </a>

                                <div className="flex items-center gap-2.5 p-3 rounded-xl bg-stone-50 dark:bg-stone-900/70 border border-stone-200/80 dark:border-stone-800">
                                    <Phone className="w-4 h-4 text-stone-400 shrink-0" />
                                    <div className="min-w-0">
                                        <div className="text-[11px] text-stone-500 dark:text-stone-400">
                                            Phone
                                        </div>
                                        <div className="text-xs font-semibold text-stone-900 dark:text-stone-100 truncate">
                                            {selectedApp.phone || 'Not provided'}
                                        </div>
                                    </div>
                                </div>

                                {selectedApp.experience_years !== null &&
                                    selectedApp.experience_years !== undefined && (
                                        <div className="flex items-center gap-2.5 p-3 rounded-xl bg-stone-50 dark:bg-stone-900/70 border border-stone-200/80 dark:border-stone-800">
                                            <Briefcase className="w-4 h-4 text-stone-400 shrink-0" />
                                            <div>
                                                <div className="text-[11px] text-stone-500 dark:text-stone-400">
                                                    Experience
                                                </div>
                                                <div className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                                                    {selectedApp.experience_years} years
                                                </div>
                                            </div>
                                        </div>
                                    )}

                                {formatExternalHref(selectedApp.linkedin_url) && (
                                    <a
                                        href={formatExternalHref(selectedApp.linkedin_url)!}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="flex items-center gap-2.5 p-3 rounded-xl bg-stone-50 dark:bg-stone-900/70 border border-stone-200/80 dark:border-stone-800 hover:border-sky-500/40 transition-colors"
                                    >
                                        <ExternalLink className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                                        <div className="min-w-0">
                                            <div className="text-[11px] text-stone-500 dark:text-stone-400">
                                                LinkedIn Profile
                                            </div>
                                            <div className="text-xs font-semibold text-sky-700 dark:text-sky-400 truncate">
                                                {selectedApp.linkedin_url}
                                            </div>
                                        </div>
                                    </a>
                                )}

                                {formatExternalHref(selectedApp.portfolio_url) && (
                                    <a
                                        href={formatExternalHref(selectedApp.portfolio_url)!}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="flex items-center gap-2.5 p-3 rounded-xl bg-stone-50 dark:bg-stone-900/70 border border-stone-200/80 dark:border-stone-800 hover:border-emerald-500/40 transition-colors"
                                    >
                                        <Globe className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                        <div className="min-w-0">
                                            <div className="text-[11px] text-stone-500 dark:text-stone-400">
                                                Portfolio
                                            </div>
                                            <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 truncate">
                                                {selectedApp.portfolio_url}
                                            </div>
                                        </div>
                                    </a>
                                )}
                            </div>

                            {/* Cover Letter */}
                            <div className="space-y-2">
                                <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-700 dark:text-stone-300">
                                    <FileText className="w-3.5 h-3.5 text-stone-400" />
                                    <span>Cover Letter &amp; Notes</span>
                                </div>
                                <div className="p-4 rounded-xl bg-stone-50 dark:bg-stone-900/70 border border-stone-200/80 dark:border-stone-800 text-xs sm:text-sm text-stone-700 dark:text-stone-300 leading-relaxed whitespace-pre-wrap max-h-60 overflow-y-auto">
                                    {selectedApp.cover_letter?.trim() ||
                                        'No cover letter was submitted with this application.'}
                                </div>
                            </div>

                            {/* Status & Resume Controls */}
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-stone-50 dark:bg-stone-900/70 border border-stone-200/80 dark:border-stone-800">
                                <div className="flex items-center gap-3">
                                    <span className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                                        Stage:
                                    </span>
                                    <Select
                                        value={
                                            String(selectedApp.status || 'new').toLowerCase() ===
                                            'applied'
                                                ? 'new'
                                                : String(selectedApp.status || 'new').toLowerCase()
                                        }
                                        onValueChange={(val) =>
                                            void handleUpdateAppStatus(selectedApp.id, val)
                                        }
                                        disabled={updatingAppId === selectedApp.id}
                                    >
                                        <SelectTrigger className="w-[150px] h-9 rounded-xl border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 text-xs font-semibold">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141210]">
                                            {APPLICATION_STATUS_OPTIONS.map((opt) => (
                                                <SelectItem
                                                    key={opt.value}
                                                    value={opt.value}
                                                    className="text-xs font-medium"
                                                >
                                                    {opt.label}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>

                                {(selectedApp.resume_url || selectedApp.resume_filename) && (
                                    <button
                                        type="button"
                                        onClick={() => void handleViewCV(selectedApp)}
                                        disabled={downloadingCvId === selectedApp.id}
                                        className={ADMIN_PRIMARY_BTN_CLASS}
                                    >
                                        {downloadingCvId === selectedApp.id ? (
                                            <Loader2 className="w-4 h-4 animate-spin" />
                                        ) : (
                                            <Download className="w-4 h-4" />
                                        )}
                                        <span>Download Resume</span>
                                    </button>
                                )}
                            </div>

                            <DialogFooter className="pt-1 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2">
                                <button
                                    type="button"
                                    onClick={() => void handleDeleteApplication(selectedApp)}
                                    disabled={deletingAppId === selectedApp.id}
                                    className={ADMIN_DANGER_BTN_CLASS}
                                >
                                    {deletingAppId === selectedApp.id ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                        <Trash2 className="w-3.5 h-3.5" />
                                    )}
                                    <span>Delete Application</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setSelectedApp(null)}
                                    className={ADMIN_SECONDARY_BTN_CLASS}
                                >
                                    Close
                                </button>
                            </DialogFooter>
                        </div>
                    )}
                </DialogContent>
            </Dialog>
        </div>
    );
}
