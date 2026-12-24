import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Lock,
  MessageSquare,
  RefreshCw,
  Send,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { supabaseBeeYield, supabaseCEBA } from "@/lib/supabase";

export interface InputRequest {
  request_id: string;
  question_en: string;
  question_sw?: string;
  quick_options: string[];
  requested_spend_override_kes?: number | null;
  asked_at_utc: string;
}

export interface OpsTask {
  task_id: string;
  task_type: "phone_call" | "field_visit" | "supplier_quote" | "spray_verify";
  status: "working" | "input_required" | "completed" | "failed" | "cancelled";
  spend_limit_kes: number;
  assigned_officer_id: string | null;
  brief: {
    objective: string;
    target_contact_name: string;
    target_phone_or_location: string;
    hive_id?: string | null;
    facts_known: string[];
    must_not_agree_to: string[];
  };
  input_requests: InputRequest[];
  input_responses: Record<string, string | number>;
  result?: {
    outcome_summary?: string;
    total_kes?: number;
    scheduled_eta_iso?: string | null;
    recommended_followup_days?: number | null;
    reason_code?: string;
    notes?: string;
  } | null;
  expires_at_utc: string;
  updated_at?: string;
}

export interface FieldOpsQueueViewProps {
  authToken?: string;
  currentOfficerId?: string;
}

const STATUS_BADGE: Record<OpsTask["status"], string> = {
  working: "bg-emerald-100 text-emerald-800 border border-emerald-200",
  input_required: "bg-amber-100 text-amber-900 border border-amber-200",
  completed: "bg-slate-100 text-slate-700 border border-slate-200",
  failed: "bg-red-100 text-red-800 border border-red-200",
  cancelled: "bg-zinc-100 text-zinc-500 border border-zinc-200",
};

async function resolveOfficerAuthSession(): Promise<{ token: string; officerId: string }> {
  for (const client of [supabaseCEBA, supabaseBeeYield, supabase]) {
    try {
      const sessionResp = await (
        client as unknown as {
          auth?: { getSession?: () => Promise<{ data?: { session?: { access_token?: string; user?: { id?: string } } } }> };
        }
      )?.auth?.getSession?.();
      const session = sessionResp?.data?.session;
      if (session?.access_token) {
        return {
          token: String(session.access_token),
          officerId: String(session.user?.id || ""),
        };
      }
    } catch {
      // try next Supabase client
    }
  }
  return { token: "", officerId: "" };
}

export const FieldOpsQueueView: React.FC<FieldOpsQueueViewProps> = ({
  authToken: propAuthToken,
  currentOfficerId: propOfficerId,
}) => {
  const [resolvedToken, setResolvedToken] = useState<string>(propAuthToken || "");
  const [resolvedOfficerId, setResolvedOfficerId] = useState<string>(propOfficerId || "");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [tasks, setTasks] = useState<OpsTask[]>([]);
  const [selected, setSelected] = useState<OpsTask | null>(null);
  const [loading, setLoading] = useState<boolean>(false);

  const [questionEn, setQuestionEn] = useState("");
  const [questionSw, setQuestionSw] = useState("");
  const [optionCsv, setOptionCsv] = useState("Approve,Skip");
  const [overrideKes, setOverrideKes] = useState<string>("");

  const [outcomeSummary, setOutcomeSummary] = useState("");
  const [supplierContact, setSupplierContact] = useState("");
  const [totalKes, setTotalKes] = useState<string>("0");
  const [followupDays, setFollowupDays] = useState<string>("");
  const [failReason, setFailReason] = useState<"no_answer" | "out_of_stock" | "over_budget" | "weather_blocked" | "other">("no_answer");
  const [failNotes, setFailNotes] = useState("");
  const [showFailForm, setShowFailForm] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (propAuthToken) {
      setResolvedToken(propAuthToken);
      if (propOfficerId) setResolvedOfficerId(propOfficerId);
      return;
    }
    let mounted = true;
    resolveOfficerAuthSession().then(({ token, officerId }) => {
      if (!mounted) return;
      if (token) setResolvedToken(token);
      if (officerId && !propOfficerId) setResolvedOfficerId(officerId);
    });
    return () => {
      mounted = false;
    };
  }, [propAuthToken, propOfficerId]);

  const effectiveOfficerId = propOfficerId || resolvedOfficerId;

  const loadTasks = useCallback(async () => {
    if (!resolvedToken) return;
    setLoading(true);
    try {
      const qs = statusFilter !== "all" ? `?status=${encodeURIComponent(statusFilter)}` : "";
      const res = await fetch(`/api/v1/ops/tasks${qs}`, {
        headers: {
          Authorization: `Bearer ${resolvedToken}`,
          "Content-Type": "application/json",
        },
      });
      if (!res.ok) return;
      const data = await res.json();
      const nextTasks: OpsTask[] = Array.isArray(data?.tasks) ? data.tasks : [];
      setTasks(nextTasks);
      setSelected((prev) => {
        if (!prev) return nextTasks[0] || null;
        return nextTasks.find((t) => t.task_id === prev.task_id) || prev;
      });
    } finally {
      setLoading(false);
    }
  }, [resolvedToken, statusFilter]);

  useEffect(() => {
    void loadTasks();
    const timer = window.setInterval(() => {
      void loadTasks();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [loadTasks]);

  const postAction = async (path: string, body?: Record<string, unknown>): Promise<OpsTask | null> => {
    if (!resolvedToken) {
      setError("Officer authentication token unavailable. Sign in again.");
      return null;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(path, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resolvedToken}`,
          "Content-Type": "application/json",
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(String(json?.detail || json?.error || `Request failed (HTTP ${res.status})`));
        return null;
      }
      return json as OpsTask;
    } catch {
      setError("Network error contacting Field Ops API.");
      return null;
    } finally {
      setBusy(false);
    }
  };

  const claimTask = async (taskId: string) => {
    const updated = await postAction(`/api/v1/ops/tasks/${encodeURIComponent(taskId)}/claim`);
    if (updated) {
      setSelected(updated);
      setNotice(`Claimed brief ${updated.task_id.slice(-6)}.`);
      await loadTasks();
    }
  };

  const askFarmer = async () => {
    if (!selected || !questionEn.trim()) return;
    const quick_options = optionCsv
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 3);
    const updated = await postAction(`/api/v1/ops/tasks/${encodeURIComponent(selected.task_id)}/ask-farmer`, {
      question_en: questionEn.trim(),
      question_sw: questionSw.trim() || null,
      quick_options,
      requested_spend_override_kes: overrideKes ? Number(overrideKes) : null,
    });
    if (updated) {
      setQuestionEn("");
      setQuestionSw("");
      setOverrideKes("");
      setSelected(updated);
      setNotice("Sent WhatsApp prompt to farmer. Brief will resume automatically once they reply.");
      await loadTasks();
    }
  };

  const submitCompletion = async () => {
    if (!selected || !outcomeSummary.trim()) return;
    const kesNum = Number(totalKes || 0);
    if (kesNum > effectiveCap) {
      setError(
        `Total KES ${kesNum.toLocaleString()} exceeds approved cap (KES ${effectiveCap.toLocaleString()}). Request a WhatsApp budget override first.`
      );
      return;
    }
    const updated = await postAction(`/api/v1/ops/tasks/${encodeURIComponent(selected.task_id)}/complete`, {
      outcome_summary: outcomeSummary.trim(),
      supplier_or_contact: supplierContact.trim() || null,
      total_kes: kesNum,
      recommended_followup_days: followupDays ? Number(followupDays) : null,
    });
    if (updated) {
      setOutcomeSummary("");
      setSupplierContact("");
      setTotalKes("0");
      setFollowupDays("");
      setSelected(updated);
      setNotice("Brief completed and deterministic summary dispatched to the farmer on WhatsApp.");
      await loadTasks();
    }
  };

  const submitFailure = async () => {
    if (!selected || !failNotes.trim()) return;
    const updated = await postAction(`/api/v1/ops/tasks/${encodeURIComponent(selected.task_id)}/fail`, {
      reason_code: failReason,
      notes: failNotes.trim(),
    });
    if (updated) {
      setFailNotes("");
      setShowFailForm(false);
      setSelected(updated);
      setNotice("Failure logged and farmer notified on WhatsApp.");
      await loadTasks();
    }
  };

  const effectiveCap = selected
    ? Math.max(selected.spend_limit_kes, Number(selected.input_responses?.approved_spend_override_kes || 0))
    : 0;
  const isAssignedToMe = Boolean(selected && selected.assigned_officer_id && selected.assigned_officer_id === effectiveOfficerId);
  const enteredKes = Number(totalKes || 0);
  const exceedsCap = Boolean(selected && enteredKes > effectiveCap);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="h-5 w-5 text-emerald-700 shrink-0" />
          <div>
            <p className="text-sm font-semibold text-emerald-950">CEBA Dream-Style Field Ops Queue</p>
            <p className="text-xs text-emerald-800">
              Strict PII isolation active: coordinators only see privacy-scoped briefs and farmer-approved KES caps—never raw farmer chat history or phone numbers.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs font-medium text-neutral-600 border border-neutral-200">
            <Clock className="h-3.5 w-3.5 text-emerald-600" />
            Live 5s sync
          </span>
          <button
            type="button"
            onClick={() => void loadTasks()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          { id: "all", label: "All Briefs" },
          { id: "working", label: "Working" },
          { id: "input_required", label: "Waiting Farmer" },
          { id: "completed", label: "Completed" },
          { id: "failed", label: "Failed" },
        ].map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setStatusFilter(f.id)}
            className={`rounded-full px-3 py-1 text-xs font-medium transition ${
              statusFilter === f.id
                ? "bg-neutral-900 text-white"
                : "bg-white text-neutral-600 border border-neutral-200 hover:bg-neutral-50"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Queue Column */}
        <div className="lg:col-span-5 space-y-3">
          {tasks.length === 0 ? (
            <div className="rounded-xl border border-dashed border-neutral-300 bg-white p-8 text-center text-sm text-neutral-500">
              No field coordinator briefs in this view yet. When a farmer delegates an agrovet call, hive visit, or spray verification on WhatsApp, it appears here automatically.
            </div>
          ) : (
            tasks.map((t) => (
              <button
                key={t.task_id}
                type="button"
                onClick={() => {
                  setSelected(t);
                  setError(null);
                  setNotice(null);
                }}
                className={`w-full text-left p-4 rounded-xl border transition ${
                  selected?.task_id === t.task_id
                    ? "border-emerald-600 bg-emerald-50/40 shadow-xs"
                    : "border-neutral-200 bg-white hover:border-neutral-300"
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="font-mono text-xs text-neutral-500">{t.task_id.slice(-8)}</span>
                  <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_BADGE[t.status]}`}>
                    {t.status.replace("_", " ")}
                  </span>
                </div>
                <p className="font-semibold text-sm text-neutral-900 line-clamp-2">{t.brief.objective}</p>
                <div className="mt-2 flex items-center justify-between text-xs text-neutral-600">
                  <span>{t.brief.target_contact_name}</span>
                  <span className="font-medium text-neutral-800">Cap: KES {t.spend_limit_kes.toLocaleString()}</span>
                </div>
              </button>
            ))
          )}
        </div>

        {/* Right Scoped Brief & Action Column */}
        <div className="lg:col-span-7">
          {!selected ? (
            <div className="p-10 text-center border border-neutral-200 rounded-xl bg-white text-sm text-neutral-500">
              Select a scoped farmer brief from the queue to inspect or claim.
            </div>
          ) : (
            <div className="p-5 sm:p-6 border border-neutral-200 rounded-xl bg-white space-y-5 shadow-xs">
              {error && (
                <div className="flex items-start gap-2 p-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-sm">
                  <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
                  <span>{error}</span>
                </div>
              )}
              {notice && (
                <div className="flex items-start gap-2 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">
                  <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0" />
                  <span>{notice}</span>
                </div>
              )}

              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-xs uppercase tracking-wide text-neutral-500 font-semibold">
                    {selected.task_type.replace("_", " ")}
                    {selected.brief.hive_id ? ` • ${selected.brief.hive_id}` : ""}
                  </p>
                  <h3 className="text-lg font-bold text-neutral-900 mt-0.5">{selected.brief.objective}</h3>
                  <p className="text-sm text-neutral-700 mt-1">
                    Contact: <strong>{selected.brief.target_contact_name}</strong> ({selected.brief.target_phone_or_location})
                  </p>
                </div>
                {!selected.assigned_officer_id && selected.status === "working" ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void claimTask(selected.task_id)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <ClipboardCheck className="h-4 w-4" />
                    Claim Brief
                  </button>
                ) : selected.assigned_officer_id ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-neutral-100 px-3 py-1 text-xs font-medium text-neutral-700">
                    <Lock className="h-3.5 w-3.5 text-emerald-600" />
                    {isAssignedToMe ? "Assigned to you" : `Claimed (${selected.assigned_officer_id.slice(0, 8)})`}
                  </span>
                ) : null}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                <div className="p-3.5 rounded-lg bg-neutral-50 border border-neutral-200/70">
                  <p className="font-semibold text-neutral-800 mb-1.5">Facts Known</p>
                  {selected.brief.facts_known.length > 0 ? (
                    <ul className="list-disc pl-4 space-y-1 text-neutral-600">
                      {selected.brief.facts_known.map((f, i) => (
                        <li key={i}>{f}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-neutral-500 text-xs">No extra notes attached.</p>
                  )}
                </div>
                <div className="p-3.5 rounded-lg bg-red-50/70 border border-red-200/70">
                  <p className="font-semibold text-red-900 mb-1.5">
                    Do Not Agree To (Cap: KES {effectiveCap.toLocaleString()})
                  </p>
                  <ul className="list-disc pl-4 space-y-1 text-red-800">
                    {selected.brief.must_not_agree_to.map((m, i) => (
                      <li key={i}>{m}</li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Farmer WhatsApp Q&A History */}
              {selected.input_requests.length > 0 && (
                <div className="p-3.5 rounded-lg border border-amber-200 bg-amber-50/60 space-y-2 text-sm">
                  <p className="font-semibold text-amber-950 flex items-center gap-1.5">
                    <MessageSquare className="h-4 w-4 text-amber-700" />
                    Farmer WhatsApp Q&amp;A
                  </p>
                  {selected.input_requests.map((q) => (
                    <div key={q.request_id} className="space-y-0.5 border-t border-amber-200/60 pt-2 first:border-0 first:pt-0">
                      <p className="text-neutral-800">Q: {q.question_en}</p>
                      <p className="text-emerald-800 font-medium">
                        A: {selected.input_responses[q.request_id] || "Waiting for farmer reply on WhatsApp..."}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {/* Completed / Failed Outcome View */}
              {selected.result && (selected.status === "completed" || selected.status === "failed") && (
                <div className="p-3.5 rounded-lg border border-neutral-200 bg-neutral-50 text-sm space-y-1">
                  <p className="font-semibold text-neutral-900">
                    {selected.status === "completed" ? "Submitted Outcome" : "Failure Record"}
                  </p>
                  <p className="text-neutral-700">
                    {selected.result.outcome_summary || selected.result.notes || "No summary recorded."}
                  </p>
                  {typeof selected.result.total_kes === "number" && (
                    <p className="text-xs font-medium text-neutral-600">
                      Total: KES {selected.result.total_kes.toLocaleString()}
                    </p>
                  )}
                </div>
              )}

              {/* Active Officer Controls */}
              {isAssignedToMe && selected.status === "working" && (
                <>
                  <div className="pt-4 border-t border-neutral-200 space-y-3">
                    <p className="text-sm font-semibold text-neutral-900">
                      Need Clarification Mid-Call? Ask Farmer on WhatsApp
                    </p>
                    <textarea
                      rows={2}
                      value={questionEn}
                      onChange={(e) => setQuestionEn(e.target.value)}
                      placeholder="English: e.g. Agrovet is out of Apivar—Formic Pro is KES 2,100. Approve substitute?"
                      className="w-full rounded-lg border border-neutral-300 p-2.5 text-sm"
                    />
                    <input
                      value={questionSw}
                      onChange={(e) => setQuestionSw(e.target.value)}
                      placeholder="Kiswahili translation (optional)"
                      className="w-full rounded-lg border border-neutral-300 p-2 text-sm"
                    />
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <input
                        value={optionCsv}
                        onChange={(e) => setOptionCsv(e.target.value)}
                        placeholder="Quick buttons (comma-separated, max 3)"
                        className="rounded-lg border border-neutral-300 p-2 text-sm"
                      />
                      <input
                        type="number"
                        min={0}
                        value={overrideKes}
                        onChange={(e) => setOverrideKes(e.target.value)}
                        placeholder="New KES cap if over budget (optional)"
                        className="rounded-lg border border-neutral-300 p-2 text-sm"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={busy || !questionEn.trim()}
                      onClick={() => void askFarmer()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-400 text-neutral-950 text-sm font-semibold hover:bg-amber-500 disabled:opacity-50"
                    >
                      <Send className="h-4 w-4" />
                      Send Question to Farmer
                    </button>
                  </div>

                  <div className="pt-4 border-t border-neutral-200 space-y-3">
                    <p className="text-sm font-semibold text-neutral-900">Submit Structured Outcome</p>
                    <textarea
                      rows={3}
                      value={outcomeSummary}
                      onChange={(e) => setOutcomeSummary(e.target.value)}
                      placeholder="Concise factual outcome (prices confirmed, items reserved, technician visit time)..."
                      className="w-full rounded-lg border border-neutral-300 p-2.5 text-sm"
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <input
                        value={supplierContact}
                        onChange={(e) => setSupplierContact(e.target.value)}
                        placeholder="Supplier / contact (optional)"
                        className="rounded-lg border border-neutral-300 p-2 text-sm"
                      />
                      <input
                        type="number"
                        min={0}
                        value={totalKes}
                        onChange={(e) => setTotalKes(e.target.value)}
                        placeholder={`Total KES (max ${effectiveCap})`}
                        className={`rounded-lg border p-2 text-sm ${
                          exceedsCap ? "border-red-500 bg-red-50 text-red-900" : "border-neutral-300"
                        }`}
                      />
                      <input
                        type="number"
                        min={1}
                        max={90}
                        value={followupDays}
                        onChange={(e) => setFollowupDays(e.target.value)}
                        placeholder="Auto follow-up days (e.g. 14)"
                        className="rounded-lg border border-neutral-300 p-2 text-sm"
                      />
                    </div>
                    {exceedsCap && (
                      <p className="text-xs font-medium text-red-700">
                        Exceeds farmer spend cap (KES {effectiveCap.toLocaleString()}). Request a WhatsApp budget override above first.
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        disabled={busy || !outcomeSummary.trim() || exceedsCap}
                        onClick={() => void submitCompletion()}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-neutral-900 text-white text-sm font-semibold hover:bg-neutral-800 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        Complete Brief &amp; Notify Farmer
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowFailForm((v) => !v)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-red-200 text-red-700 text-xs font-semibold hover:bg-red-50"
                      >
                        <XCircle className="h-4 w-4" />
                        {showFailForm ? "Hide Failure Form" : "Mark Blocked / Failed"}
                      </button>
                    </div>

                    {showFailForm && (
                      <div className="rounded-lg border border-red-200 bg-red-50/50 p-3.5 space-y-2.5">
                        <select
                          value={failReason}
                          onChange={(e) => setFailReason(e.target.value as typeof failReason)}
                          className="w-full rounded-lg border border-red-200 bg-white p-2 text-sm"
                        >
                          <option value="no_answer">No answer</option>
                          <option value="out_of_stock">Out of stock</option>
                          <option value="over_budget">Over budget</option>
                          <option value="weather_blocked">Weather blocked</option>
                          <option value="other">Other</option>
                        </select>
                        <textarea
                          rows={2}
                          value={failNotes}
                          onChange={(e) => setFailNotes(e.target.value)}
                          placeholder="Brief factual explanation for the farmer..."
                          className="w-full rounded-lg border border-red-200 bg-white p-2 text-sm"
                        />
                        <button
                          type="button"
                          disabled={busy || !failNotes.trim()}
                          onClick={() => void submitFailure()}
                          className="px-3.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 disabled:opacity-50"
                        >
                          Confirm Failure &amp; Notify Farmer
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default FieldOpsQueueView;
