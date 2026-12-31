import { supabase, supabaseBeeYield, supabaseCEBA, supabaseShop } from "@/lib/supabase";
import { API_V1_URL, apiPost, apiGet, apiPatch } from "./api";

/** Helper to get a working supabase client */
const getSupabase = () => {
    return supabase || supabaseBeeYield || supabaseCEBA || supabaseShop;
};

export interface ContactSubmission {
    first_name: string;
    last_name: string;
    email: string;
    phone: string;
    city: string;
    state: string;
    country: string;
    inquiry_type: "grower" | "beekeeper" | "general" | "diseases" | "partner" | "panda-miti" | "careers" | "In-Land Technology" | "In-Hive Technology";
    company?: string;
    farm_name?: string;
    apiary_name?: string;
    crop_type?: string;
    acres?: number;
    hive_count?: number;
    experience_years?: string;
    topic: string;
    message?: string;
    form_specific_data?: Record<string, unknown>;
}

export interface PollinationRequest {
    full_name: string;
    email?: string;
    phone: string;
    farm_name?: string;
    farm_location: string;
    crop_type: string;
    acres: number;
    preferred_start_date: string;
    additional_info?: string;
    quote_reference?: string;
    county?: string;
    target_fpa?: number;
    hives_requested?: string;
    monitoring_tier?: string;
    pool_neighbours?: boolean;
    bloom_window?: string;
}

export interface NewsletterSubscription {
    email: string;
    first_name?: string;
    source?: string;
}

export interface ImpactReportRequest {
    email: string;
    first_name?: string;
    pdf_base64?: string;
    report_type?: "impact" | "esg";
}

export interface ImpactReportResponse {
    status: string;
    message: string;
    email_sent?: boolean;
    subscribed?: boolean;
}

/** Dedicated Contact Message (PRD Engagement Module) */
export interface ContactMessage {
    full_name: string;
    email: string;
    subject?: string;
    message: string;
}

export interface CareerApplicationInput {
    job_id?: string;
    job_title?: string;
    full_name: string;
    email: string;
    phone?: string;
    linkedin_url?: string;
    cover_letter?: string;
    resume?: File | null;
}

/** Contact message row returned from DB */
export interface ContactMessageRow {
    id: string;
    full_name: string;
    email: string;
    subject: string | null;
    message: string;
    status: "new" | "read" | "replied" | "archived";
    created_at: string;
}

type ContactServiceResponse = {
    status: string;
    message: string;
    reference_id?: string;
    queued_offline?: boolean;
};

type FallbackError = Error & {
    status?: number;
    responseBody?: unknown;
};

const CONTACT_OUTBOX_KEY = "beeyield_contact_outbox";
const OFFLINE_SUCCESS_MESSAGE = "We've received your submission and will process it as soon as the service is available.";

const TABLE_TO_ENDPOINT: Record<string, string> = {
    contact_submissions: "/contact/submit",
    pollination_requests: "/contact/pollination",
    newsletter_subscribers: "/contact/newsletter",
    contact_messages: "/contact/message",
    job_applications: "/careers/apply",
};

type QueuedContactSubmission = {
    id: string;
    table: string;
    operation: "insert" | "upsert";
    payload: Record<string, unknown>;
    onConflict?: string;
    queuedAt: string;
};

let memoryQueue: QueuedContactSubmission[] = [];

function canUseBrowserStorage() {
    return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

function getQueuedSubmissions(): QueuedContactSubmission[] {
    if (!canUseBrowserStorage()) return memoryQueue;

    try {
        const rawQueue = window.localStorage.getItem(CONTACT_OUTBOX_KEY);
        if (!rawQueue) return [];
        const parsed = JSON.parse(rawQueue);
        return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
        console.warn("[ContactService] Could not read queued submissions:", error);
        return memoryQueue;
    }
}

function setQueuedSubmissions(queue: QueuedContactSubmission[]) {
    memoryQueue = queue;
    if (!canUseBrowserStorage()) return;

    try {
        window.localStorage.setItem(CONTACT_OUTBOX_KEY, JSON.stringify(queue));
    } catch (error) {
        console.warn("[ContactService] Could not persist queued submissions:", error);
    }
}

function queueSubmission(
    table: string,
    operation: QueuedContactSubmission["operation"],
    payload: Record<string, unknown>,
    onConflict?: string,
) {
    const queue = getQueuedSubmissions();
    queue.push({
        id: typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
        table,
        operation,
        payload,
        onConflict,
        queuedAt: new Date().toISOString(),
    });
    setQueuedSubmissions(queue);
}

async function submitQueuedItem(item: QueuedContactSubmission) {
    const endpoint = TABLE_TO_ENDPOINT[item.table];

    if (endpoint) {
        await apiPost<ContactServiceResponse>(endpoint, item.payload);
        return;
    }

    const client = getSupabase();
    if (!client) {
        throw new Error("Supabase is not configured for queued submission flush.");
    }

    const query = (client as any).from(item.table);
    const { error } = item.operation === "upsert"
        ? await query.upsert(item.payload, { onConflict: item.onConflict })
        : await query.insert(item.payload);

    if (error) throw error;
}

async function flushQueuedSubmissions() {
    const queue = getQueuedSubmissions();
    if (queue.length === 0) return;

    const pending: QueuedContactSubmission[] = [];

    for (const item of queue) {
        try {
            await submitQueuedItem(item);
        } catch {
            pending.push(item);
        }
    }

    setQueuedSubmissions(pending);
}

if (typeof window !== "undefined") {
    window.addEventListener("online", () => {
        void flushQueuedSubmissions();
    });
    void flushQueuedSubmissions();
}

function shouldUseSupabaseFallback(error: unknown) {
    const typedError = error as FallbackError;
    const message = typedError?.message ?? String(error ?? "");

    return (
        error instanceof TypeError ||
        typedError?.status === undefined ||
        typedError.status >= 500 ||
        typedError.status === 404 ||
        typedError.status === 405 ||
        typedError.status === 401 ||
        /failed to fetch|fetch failed|networkerror|network error|load failed|err_connection_refused|connection timeout/i.test(message)
    );
}

function isSupabasePermissionError(error: any) {
    return error?.code === "42501" || /row-level security|permission denied|violates row-level security/i.test(error?.message ?? "");
}

function queueFallbackRow(
    table: string,
    operation: QueuedContactSubmission["operation"],
    payload: Record<string, unknown>,
    onConflict?: string,
) {
    queueSubmission(table, operation, payload, onConflict);
    console.warn(`[ContactService] Queued "${table}" submission locally. ${OFFLINE_SUCCESS_MESSAGE}`);
}

async function insertFallbackRow(table: string, payload: Record<string, unknown>): Promise<boolean> {
    const client = getSupabase();
    if (!client) {
        const url = import.meta.env.VITE_SUPABASE_URL ? "present" : "missing";
        const key = import.meta.env.VITE_SUPABASE_ANON_KEY ? "present" : "missing";
        console.warn(`[ContactService] Supabase fallback unavailable. Config: URL ${url}, Key ${key}. Queueing "${table}" submission locally.`);
        queueFallbackRow(table, "insert", payload);
        return true;
    }

    let error: any;
    try {
        ({ error } = await (client as any).from(table).insert(payload));
    } catch (insertError) {
        error = insertError;
    }

    if (error) {
        console.error(`[ContactService] Supabase fallback INSERT into "${table}" failed:`, error.message, `(code: ${error.code})`);

        if (isSupabasePermissionError(error)) {
            console.warn(`[ContactService] Public insert policy is not available for "${table}".`);
        }

        queueFallbackRow(table, "insert", payload);
        return true;
    }
    return false;
}

async function upsertFallbackRow(table: string, payload: Record<string, unknown>, onConflict: string) {
    const client = getSupabase();
    if (!client) {
        const url = import.meta.env.VITE_SUPABASE_URL ? "present" : "missing";
        const key = import.meta.env.VITE_SUPABASE_ANON_KEY ? "present" : "missing";
        console.warn(`[ContactService] Supabase fallback unavailable. Config: URL ${url}, Key ${key}. Queueing "${table}" submission locally.`);
        queueFallbackRow(table, "upsert", payload, onConflict);
        return;
    }

    let error: any;
    try {
        ({ error } = await (client as any)
            .from(table)
            .upsert(payload, { onConflict }));
    } catch (upsertError) {
        error = upsertError;
    }

    if (error) {
        console.error(`[ContactService] Supabase fallback UPSERT into "${table}" failed:`, error.message, `(code: ${error.code})`);

        if (isSupabasePermissionError(error)) {
            console.warn(`[ContactService] Public upsert policy is not available for "${table}".`);
        }

        queueFallbackRow(table, "upsert", payload, onConflict);
    }
}

export const submitContactForm = async (data: ContactSubmission) => {
    try {
        return await apiPost<ContactServiceResponse>("/contact/submit", data);
    } catch (apiError) {
        if (shouldUseSupabaseFallback(apiError)) {
            console.info("[ContactService] Backend API unavailable, using Supabase fallback for contact form.");
            await insertFallbackRow("contact_submissions", {
                ...data,
                name: `${data.first_name} ${data.last_name}`.trim(),
                subject: `${data.inquiry_type.toUpperCase()}: ${data.topic}`,
                status: "new",
            });

            return {
                status: "success",
                message: "Thank you for contacting us! We've received your inquiry and will get back to you shortly.",
            };
        }

        console.error("Error submitting contact form:", apiError);
        throw apiError;
    }
};

export const submitPollinationRequest = async (data: PollinationRequest) => {
    try {
        return await apiPost<ContactServiceResponse>("/contact/pollination", data);
    } catch (apiError) {
        if (shouldUseSupabaseFallback(apiError)) {
            console.info("[ContactService] Backend API unavailable, using Supabase fallback for pollination request.");
            const queuedOffline = await insertFallbackRow("pollination_requests", {
                ...data,
                status: "pending",
            });

            return {
                status: "success",
                reference_id: data.quote_reference,
                queued_offline: queuedOffline,
                message: queuedOffline
                    ? "Saved offline on your device and queued to sync automatically. Tap WhatsApp for an immediate reply."
                    : "Thank you for your interest in our pollination services! We've received your request and will contact you shortly to discuss your needs.",
            };
        }

        console.error("Error submitting pollination request:", apiError);
        throw apiError;
    }
};

export const submitNewsletterSubscription = async (data: NewsletterSubscription) => {
    try {
        return await apiPost<ContactServiceResponse>("/contact/newsletter", data);
    } catch (apiError) {
        if (shouldUseSupabaseFallback(apiError)) {
            console.info("[ContactService] Backend API unavailable, using Supabase fallback for newsletter subscription.");
            await upsertFallbackRow(
                "newsletter_subscribers",
                {
                    email: data.email,
                    first_name: data.first_name ?? null,
                    source: data.source ?? "footer",
                },
                "email",
            );

            return {
                status: "success",
                message: "Welcome to BeeYield! You're now subscribed to our newsletter.",
            };
        }

        console.error("Error subscribing to newsletter:", apiError);
        throw apiError;
    }
};

/** Email the 2026 Impact Report PDF and automatically subscribe the requester to the newsletter. */
export const requestImpactReportEmail = async (
    data: ImpactReportRequest,
): Promise<ImpactReportResponse> => {
    try {
        return await apiPost<ImpactReportResponse>("/contact/impact-report", data);
    } catch (apiError) {
        if (shouldUseSupabaseFallback(apiError)) {
            console.info("[ContactService] Backend API unavailable, using Supabase fallback for impact report subscription.");
            await upsertFallbackRow(
                "newsletter_subscribers",
                {
                    email: data.email,
                    first_name: data.first_name ?? null,
                    source: data.report_type === "esg" ? "esg_report" : "impact_report",
                },
                "email",
            );

            return {
                status: "success",
                email_sent: false,
                subscribed: true,
                message: "You're subscribed to our newsletter! Your 2026 Impact Report PDF is downloading now.",
            };
        }

        console.error("Error requesting impact report:", apiError);
        throw apiError;
    }
};

/** Submit a dedicated contact message (public) */
export const submitContactMessage = async (data: ContactMessage) => {
    try {
        return await apiPost<ContactServiceResponse>("/contact/message", data);
    } catch (apiError) {
        if (shouldUseSupabaseFallback(apiError)) {
            console.info("[ContactService] Backend API unavailable, using Supabase fallback for contact message.");
            await insertFallbackRow("contact_messages", {
                ...data,
                status: "new",
            });

            return {
                status: "success",
                message: "Message sent! We will get back to you shortly.",
            };
        }

        console.error("Error submitting contact message:", apiError);
        throw apiError;
    }
};

/** Get all contact messages (admin only) */
export const getContactMessages = async (status?: string, limit = 50) => {
    try {
        const params = new URLSearchParams();
        if (status) params.append("status", status);
        params.append("limit", String(limit));
        const query = params.toString();
        return await apiGet<ContactMessageRow[]>(`/contact/messages${query ? `?${query}` : ""}`);
    } catch (error) {
        console.error("Error fetching contact messages:", error);
        throw error;
    }
};

/** Update a contact message status (admin only) */
export const updateContactMessageStatus = async (messageId: string, status: "new" | "read" | "replied" | "archived") => {
    try {
        return await apiPatch<{ status: string; message: string }>(`/contact/messages/${messageId}/status`, { status });
    } catch (error) {
        console.error("Error updating message status:", error);
        throw error;
    }
};

/** Submit a career / job application (supports FormData with PDF resume or JSON, with Supabase fallback). */
export const submitCareerApplication = async (
    input: CareerApplicationInput | FormData,
): Promise<ContactServiceResponse> => {
    const url = `${API_V1_URL}/careers/apply`;

    const extractFallbackFields = () => {
        if (typeof FormData !== "undefined" && input instanceof FormData) {
            const resumeVal = input.get("resume");
            const resumeFile = typeof File !== "undefined" && resumeVal instanceof File ? resumeVal : null;
            return {
                job_id: String(input.get("job_id") || "").trim() || undefined,
                job_title: String(input.get("job_title") || "").trim() || "General Application",
                full_name: String(input.get("full_name") || "").trim(),
                email: String(input.get("email") || "").trim(),
                phone: String(input.get("phone") || "").trim() || "N/A",
                linkedin_url: String(input.get("linkedin_url") || "").trim() || undefined,
                cover_letter: String(input.get("cover_letter") || "").trim() || undefined,
                resume_filename: resumeFile?.name,
                resume_content_type: resumeFile?.type,
                resume_size_bytes: resumeFile?.size,
            };
        }

        const data = input as CareerApplicationInput;
        return {
            job_id: data.job_id,
            job_title: data.job_title || "General Application",
            full_name: data.full_name.trim(),
            email: data.email.trim(),
            phone: data.phone?.trim() || "N/A",
            linkedin_url: data.linkedin_url?.trim() || undefined,
            cover_letter: data.cover_letter?.trim() || undefined,
            resume_filename: data.resume?.name,
            resume_content_type: data.resume?.type,
            resume_size_bytes: data.resume?.size,
        };
    };

    try {
        let body: BodyInit;
        const headers: Record<string, string> = {};

        if (typeof FormData !== "undefined" && input instanceof FormData) {
            body = input;
        } else {
            const data = input as CareerApplicationInput;
            if (data.resume) {
                const fd = new FormData();
                if (data.job_id) fd.append("job_id", data.job_id);
                if (data.job_title) fd.append("job_title", data.job_title);
                fd.append("full_name", data.full_name);
                fd.append("email", data.email);
                if (data.phone) fd.append("phone", data.phone);
                if (data.linkedin_url) fd.append("linkedin_url", data.linkedin_url);
                if (data.cover_letter) fd.append("cover_letter", data.cover_letter);
                fd.append("resume", data.resume);
                body = fd;
            } else {
                headers["Content-Type"] = "application/json";
                body = JSON.stringify({
                    job_id: data.job_id,
                    job_title: data.job_title,
                    full_name: data.full_name,
                    email: data.email,
                    phone: data.phone,
                    linkedin_url: data.linkedin_url,
                    cover_letter: data.cover_letter,
                });
            }
        }

        const response = await fetch(url, {
            method: "POST",
            headers,
            body,
            signal: typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined,
        });

        if (!response.ok) {
            const errorData = await response.json().catch(() => ({ detail: response.statusText }));
            const err = new Error(errorData.detail || errorData.message || `API Error: ${response.status}`) as FallbackError;
            err.status = response.status;
            err.responseBody = errorData;
            throw err;
        }

        return (await response.json()) as ContactServiceResponse;
    } catch (apiError) {
        if (shouldUseSupabaseFallback(apiError)) {
            console.info("[ContactService] Backend API unavailable, using Supabase fallback for career application.");
            const fields = extractFallbackFields();
            const parts = fields.full_name.split(/\s+/);
            const firstName = parts[0] || fields.full_name || "Applicant";
            const lastName = parts.slice(1).join(" ") || "Applicant";

            const client = getSupabase();
            let inserted = false;
            if (client) {
                try {
                    const { error } = await (client as any).from("job_applications").insert({
                        job_id: fields.job_id,
                        job_title: fields.job_title,
                        full_name: fields.full_name,
                        email: fields.email,
                        phone: fields.phone,
                        linkedin_url: fields.linkedin_url,
                        cover_letter: fields.cover_letter,
                        resume_filename: fields.resume_filename,
                        status: "new",
                    });
                    if (!error) inserted = true;
                } catch {
                    inserted = false;
                }
            }

            if (!inserted) {
                await insertFallbackRow("contact_submissions", {
                    first_name: firstName,
                    last_name: lastName,
                    name: fields.full_name,
                    email: fields.email,
                    phone: fields.phone,
                    city: "Nairobi",
                    state: "Nairobi",
                    country: "Kenya",
                    inquiry_type: "careers",
                    topic: `Career Application — ${fields.job_title}`,
                    subject: `CAREERS: ${fields.job_title}`,
                    message: [
                        `Role: ${fields.job_title}`,
                        fields.job_id ? `Job ID: ${fields.job_id}` : null,
                        fields.linkedin_url ? `LinkedIn: ${fields.linkedin_url}` : null,
                        fields.resume_filename ? `Resume: ${fields.resume_filename}` : null,
                        fields.cover_letter || null,
                    ]
                        .filter(Boolean)
                        .join("\n"),
                    status: "new",
                });
            }

            return {
                status: "success",
                message: "Application received! We will review your details and contact you shortly.",
            };
        }

        console.error("Error submitting career application:", apiError);
        throw apiError;
    }
};
