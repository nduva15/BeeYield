import { supabase } from "@/integrations/supabase/client";
import { supabaseBeeYield } from "@/lib/supabase";
import { apiDelete, apiGet } from "@/services/api";

export type CebaConversationSource = "web" | "whatsapp" | "sms" | "telegram" | "imessage";

export interface CebaConversation {
  id: string;
  title: string;
  updated_at: string;
  source?: CebaConversationSource;
  channel?: string | null;
  latest_prompt?: string | null;
  message_count?: number;
  search_text?: string;
}

export interface CebaChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  created_at?: string;
  source_channel?: string | null;
}

interface StoredHistory {
  conversations: CebaConversation[];
  messagesByConv: Record<string, CebaChatMessage[]>;
  deletedIds?: string[];
  clearedBefore?: string | null;
}

export const CEBA_HISTORY_UPDATED_EVENT = "beeyield:ceba-history-updated";

export interface CebaHistoryUpdatedDetail {
  conversationId?: string | null;
  source?: CebaConversationSource;
}

export function notifyCebaHistoryUpdated(detail?: CebaHistoryUpdatedDetail): void {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new CustomEvent<CebaHistoryUpdatedDetail>(CEBA_HISTORY_UPDATED_EVENT, { detail }));
  } catch {
    // Ignore CustomEvent issues in restricted environments
  }
}

const STORAGE_PREFIX = "ceba_ai_history_v2_";
const MAX_CONVERSATIONS = 100;
const MAX_TOMBSTONES = 500;
const WHATSAPP_SESSION_WINDOW_MS = 30 * 60 * 1000;
const GENERIC_WHATSAPP_TITLES = new Set([
  "hi",
  "hello",
  "hey",
  "habari",
  "jambo",
  "mambo",
  "sasa",
  "niaje",
  "help",
  "msaada",
  "menu",
  "commands",
  "status",
  "hali",
  "brief",
  "muhtasari",
  "ripoti",
  "whatsapp chat",
  "whatsapp ceba chat",
  "whatsapp daily briefing",
  "new chat",
  "new conversation",
]);

function getStorageKey(scopeKey: string): string {
  return `${STORAGE_PREFIX}${scopeKey || "guest"}`;
}

function getAllScopeKeys(userId?: string | null, deviceId?: string | null): string[] {
  // Strictly isolate authenticated users from shared device/guest scopes on cooperative tablets.
  if (userId) return [userId];
  if (deviceId) return [deviceId];
  return ["guest"];
}

function getActiveSupabase() {
  return supabaseBeeYield || supabase;
}

function normalizeSource(rawSource?: unknown, rawChannel?: unknown, meta?: unknown): CebaConversationSource {
  const m = meta && typeof meta === "object" ? (meta as Record<string, unknown>) : {};
  const candidate = String(rawSource || rawChannel || m.source || m.channel || "web")
    .trim()
    .toLowerCase();
  if (candidate === "whatsapp" || candidate === "sms" || candidate === "telegram" || candidate === "imessage") {
    return candidate;
  }
  return "web";
}

function makeTitleFromPrompt(prompt: string, fallback = "WhatsApp CEBA Chat"): string {
  const clean = prompt.replace(/\s+/g, " ").trim();
  if (!clean) return fallback;
  return clean.length <= 55 ? clean : `${clean.slice(0, 54).trimEnd()}…`;
}

function makeSnippet(text?: string | null): string | null {
  if (!text) return null;
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return null;
  return clean.length <= 140 ? clean : `${clean.slice(0, 139).trimEnd()}…`;
}

function buildSearchText(
  msgs: CebaChatMessage[],
  title?: string,
  latestPrompt?: string | null,
  existingSearchText?: string,
): string {
  const parts: string[] = [];
  if (title) parts.push(title);
  if (latestPrompt) parts.push(latestPrompt);
  for (const m of msgs) {
    if (m?.content) parts.push(String(m.content).replace(/\s+/g, " ").trim());
  }
  if (msgs.length === 0 && existingSearchText) {
    parts.push(existingSearchText);
  }
  return parts.join(" ").toLowerCase().slice(0, 2000);
}

function enrichConversationMetadata(
  conv: CebaConversation,
  msgs: CebaChatMessage[],
): CebaConversation {
  const latestUser = [...msgs].reverse().find((m) => m.role === "user" && m.content?.trim());
  const latestPrompt = conv.latest_prompt || makeSnippet(latestUser?.content);
  const messageCount = msgs.length > 0 ? msgs.length : conv.message_count;
  const searchText = buildSearchText(msgs, conv.title, latestPrompt, conv.search_text);
  return {
    ...conv,
    source: conv.source || (conv.channel === "whatsapp" ? "whatsapp" : "web"),
    latest_prompt: latestPrompt ?? null,
    message_count: messageCount,
    search_text: searchText,
  };
}

function readLocal(scopeKey: string): StoredHistory {
  if (typeof window === "undefined") {
    return { conversations: [], messagesByConv: {}, deletedIds: [], clearedBefore: null };
  }
  try {
    const raw = localStorage.getItem(getStorageKey(scopeKey));
    if (!raw) return { conversations: [], messagesByConv: {}, deletedIds: [], clearedBefore: null };
    const parsed = JSON.parse(raw);
    return {
      conversations: Array.isArray(parsed?.conversations) ? parsed.conversations : [],
      messagesByConv:
        parsed?.messagesByConv && typeof parsed.messagesByConv === "object"
          ? parsed.messagesByConv
          : {},
      deletedIds: Array.isArray(parsed?.deletedIds) ? parsed.deletedIds.map(String) : [],
      clearedBefore: typeof parsed?.clearedBefore === "string" ? parsed.clearedBefore : null,
    };
  } catch {
    return { conversations: [], messagesByConv: {}, deletedIds: [], clearedBefore: null };
  }
}

function writeLocal(scopeKey: string, state: StoredHistory): void {
  if (typeof window === "undefined") return;
  try {
    const deletedSet = new Set(state.deletedIds || []);
    const clearedTs = state.clearedBefore ? new Date(state.clearedBefore).getTime() : 0;
    const trimmedConvs = [...state.conversations]
      .filter((c) => {
        if (!c?.id || deletedSet.has(c.id)) return false;
        if (clearedTs > 0 && new Date(c.updated_at || 0).getTime() <= clearedTs) return false;
        return true;
      })
      .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())
      .slice(0, MAX_CONVERSATIONS);
    const keepIds = new Set(trimmedConvs.map((c) => c.id));
    const trimmedMsgs: Record<string, CebaChatMessage[]> = {};
    for (const [cid, msgs] of Object.entries(state.messagesByConv)) {
      if (keepIds.has(cid)) trimmedMsgs[cid] = msgs;
    }
    const trimmedDeleted = Array.from(deletedSet).slice(-MAX_TOMBSTONES);
    localStorage.setItem(
      getStorageKey(scopeKey),
      JSON.stringify({
        conversations: trimmedConvs,
        messagesByConv: trimmedMsgs,
        deletedIds: trimmedDeleted,
        clearedBefore: state.clearedBefore || null,
      }),
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function getScopeKey(userId?: string | null, deviceId?: string | null): string {
  return userId || deviceId || "guest";
}

export function readCachedConversations(userId?: string | null, deviceId?: string | null): CebaConversation[] {
  const local = readLocal(getScopeKey(userId, deviceId));
  const deletedSet = new Set(local.deletedIds || []);
  const clearedTs = local.clearedBefore ? new Date(local.clearedBefore).getTime() : 0;
  return [...local.conversations]
    .filter((c) => {
      if (!c?.id || deletedSet.has(c.id)) return false;
      if (clearedTs > 0 && new Date(c.updated_at || 0).getTime() <= clearedTs) return false;
      return true;
    })
    .map((c) => enrichConversationMetadata(c, local.messagesByConv[c.id] || []))
    .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime());
}

/**
 * Immediately persist a WhatsApp prompt + reply into the user's CEBA AI local history
 * and notify any open CEBA AI History UI so Widget / Hub interactions show up right away.
 */
export function recordWhatsAppTurnInLocalHistory(params: {
  userId?: string | null;
  deviceId?: string | null;
  conversationId?: string | null;
  userPrompt?: string | null;
  assistantReply?: string | null;
  createdAt?: string | null;
}): string | null {
  const { userId, deviceId, conversationId, userPrompt, assistantReply, createdAt } = params;
  if (!userId && !deviceId) return null;

  const cleanPrompt = (userPrompt || "").trim();
  const cleanReply = (assistantReply || "").trim();
  if (!cleanPrompt && !cleanReply) return null;

  const scopeKey = getScopeKey(userId, deviceId);
  const local = readLocal(scopeKey);
  const deletedSet = new Set(local.deletedIds || []);
  const clearedTs = local.clearedBefore ? new Date(local.clearedBefore).getTime() : 0;

  const nowMs = createdAt ? Date.parse(createdAt) || Date.now() : Date.now();
  const inIso = new Date(nowMs).toISOString();
  const outIso = new Date(cleanPrompt && cleanReply ? nowMs + 1 : nowMs).toISOString();

  let targetConv: CebaConversation | undefined;
  if (conversationId && !deletedSet.has(conversationId)) {
    targetConv = local.conversations.find((c) => c.id === conversationId);
  }

  if (!targetConv && !conversationId) {
    targetConv = local.conversations.find((c) => {
      if (!c?.id || deletedSet.has(c.id)) return false;
      const src = c.source || (c.channel === "whatsapp" ? "whatsapp" : "web");
      if (src !== "whatsapp") return false;
      const uMs = new Date(c.updated_at || 0).getTime();
      if (clearedTs > 0 && uMs <= clearedTs) return false;
      return Math.abs(nowMs - uMs) <= WHATSAPP_SESSION_WINDOW_MS;
    });
  }

  const targetId = targetConv?.id || conversationId || crypto.randomUUID();
  const existingMsgs = [...(local.messagesByConv[targetId] || [])];

  const appendIfNew = (role: "user" | "assistant", content: string, ts: string) => {
    const norm = content.replace(/\s+/g, " ").trim();
    const isDup = existingMsgs.some((m) => {
      if (m.role !== role) return false;
      if (m.content.replace(/\s+/g, " ").trim() !== norm) return false;
      const mMs = m.created_at ? Date.parse(m.created_at) : NaN;
      if (Number.isNaN(mMs)) return true;
      return Math.abs(Date.parse(ts) - mMs) <= 10_000;
    });
    if (!isDup) {
      existingMsgs.push({
        id: crypto.randomUUID(),
        role,
        content,
        created_at: ts,
        source_channel: "whatsapp",
      });
    }
  };

  if (cleanPrompt) appendIfNew("user", cleanPrompt, inIso);
  if (cleanReply) appendIfNew("assistant", cleanReply, outIso);

  let nextTitle = targetConv?.title || makeTitleFromPrompt(cleanPrompt, "WhatsApp CEBA Chat");
  const normCurrentTitle = nextTitle.replace(/\s+/g, " ").trim().toLowerCase().replace(/[….!?]+$/g, "");
  const normPrompt = cleanPrompt.replace(/\s+/g, " ").trim().toLowerCase().replace(/[.!?]+$/g, "");
  if (
    targetConv &&
    (GENERIC_WHATSAPP_TITLES.has(normCurrentTitle) || normCurrentTitle.startsWith("whatsapp ")) &&
    normPrompt.length > 6 &&
    !GENERIC_WHATSAPP_TITLES.has(normPrompt)
  ) {
    nextTitle = makeTitleFromPrompt(cleanPrompt, nextTitle);
  }

  const updatedConv: CebaConversation = enrichConversationMetadata(
    {
      id: targetId,
      title: nextTitle,
      updated_at: outIso,
      source: "whatsapp",
      channel: "whatsapp",
      latest_prompt: cleanPrompt ? makeSnippet(cleanPrompt) : targetConv?.latest_prompt,
    },
    existingMsgs,
  );

  // If this conversation was previously deleted or predated clearAll, un-suppress its exact id on new turn
  if (deletedSet.has(targetId)) {
    deletedSet.delete(targetId);
  }

  local.deletedIds = Array.from(deletedSet);
  local.messagesByConv[targetId] = existingMsgs;
  local.conversations = [
    updatedConv,
    ...local.conversations.filter((c) => c.id !== targetId),
  ];
  writeLocal(scopeKey, local);

  notifyCebaHistoryUpdated({ conversationId: targetId, source: "whatsapp" });
  return targetId;
}

async function fetchSupabaseConversations(
  sb: any,
  userId?: string | null,
  deviceId?: string | null,
): Promise<any[] | null> {
  if (!sb) return null;
  if (userId) {
    const rich = await sb
      .from("conversations")
      .select("id, title, updated_at, source, channel, metadata")
      .eq("user_id", userId)
      .order("updated_at", { ascending: false })
      .limit(MAX_CONVERSATIONS);
    if (!rich.error && Array.isArray(rich.data)) {
      return rich.data;
    }
    const basicByUser = await sb
      .from("conversations")
      .select("id, title, updated_at")
      .eq("user_id", userId)
      .order("updated_at", { ascending: false })
      .limit(MAX_CONVERSATIONS);
    if (!basicByUser.error && Array.isArray(basicByUser.data)) {
      return basicByUser.data;
    }
    const fallbackByDevice = await sb
      .from("conversations")
      .select("id, title, updated_at")
      .eq("device_id", userId)
      .order("updated_at", { ascending: false })
      .limit(MAX_CONVERSATIONS);
    if (!fallbackByDevice.error && Array.isArray(fallbackByDevice.data)) {
      return fallbackByDevice.data;
    }
    return null;
  }

  if (deviceId) {
    const richDev = await sb
      .from("conversations")
      .select("id, title, updated_at, source, channel, metadata")
      .eq("device_id", deviceId)
      .order("updated_at", { ascending: false })
      .limit(MAX_CONVERSATIONS);
    if (!richDev.error && Array.isArray(richDev.data)) {
      return richDev.data;
    }
    const basicDev = await sb
      .from("conversations")
      .select("id, title, updated_at")
      .eq("device_id", deviceId)
      .order("updated_at", { ascending: false })
      .limit(MAX_CONVERSATIONS);
    if (!basicDev.error && Array.isArray(basicDev.data)) {
      return basicDev.data;
    }
  }
  return null;
}

/**
 * Load conversations from Supabase (scoped by user_id or device_id), the backend
 * WhatsApp CEBA history sync endpoint, and per-user localStorage, merging by id
 * with newest `updated_at` winning while strictly respecting tombstones.
 */
export async function listCebaConversations(
  userId?: string | null,
  deviceId?: string | null,
): Promise<CebaConversation[]> {
  const scopeKey = getScopeKey(userId, deviceId);
  const local = readLocal(scopeKey);
  const deletedSet = new Set<string>(local.deletedIds || []);
  let clearedTs = local.clearedBefore ? new Date(local.clearedBefore).getTime() : 0;

  // Also respect tombstones recorded on deviceId scope when signed in
  for (const k of getAllScopeKeys(userId, deviceId)) {
    if (k === scopeKey) continue;
    const other = readLocal(k);
    for (const did of other.deletedIds || []) deletedSet.add(did);
    if (other.clearedBefore) {
      clearedTs = Math.max(clearedTs, new Date(other.clearedBefore).getTime());
    }
  }

  const isSuppressed = (id: string, updatedAt?: string): boolean => {
    if (deletedSet.has(id)) return true;
    if (clearedTs > 0 && new Date(updatedAt || 0).getTime() <= clearedTs) return true;
    return false;
  };

  const merged = new Map<string, CebaConversation>();
  const nextMessagesByConv: Record<string, CebaChatMessage[]> = { ...local.messagesByConv };

  for (const c of local.conversations) {
    if (c?.id && !isSuppressed(c.id, c.updated_at)) {
      merged.set(c.id, enrichConversationMetadata(c, nextMessagesByConv[c.id] || []));
    }
  }

  const sb = getActiveSupabase();
  const [sbRows, waSyncPayload] = await Promise.all([
    sb && (userId || deviceId)
      ? fetchSupabaseConversations(sb, userId, deviceId).catch(() => null)
      : Promise.resolve(null),
    userId
      ? apiGet<{ conversations?: any[]; messagesByConv?: Record<string, any[]> }>(
          "/ceba/history/whatsapp?limit=50",
        ).catch(() => null)
      : Promise.resolve(null),
  ]);

  if (Array.isArray(sbRows)) {
    for (const r of sbRows) {
      if (!r?.id) continue;
      const rid = String(r.id);
      const rUpdated = r.updated_at || new Date(0).toISOString();
      if (isSuppressed(rid, rUpdated)) continue;
      const existing = merged.get(rid);
      const remoteTs = new Date(rUpdated).getTime();
      const localTs = existing ? new Date(existing.updated_at || 0).getTime() : -1;
      const meta = r.metadata && typeof r.metadata === "object" ? (r.metadata as Record<string, unknown>) : {};
      const src = normalizeSource(r.source, r.channel, meta);
      if (!existing || remoteTs >= localTs) {
        merged.set(
          rid,
          enrichConversationMetadata(
            {
              id: rid,
              title: String(r.title || "Untitled chat"),
              updated_at: r.updated_at || new Date().toISOString(),
              source: src,
              channel: r.channel ? String(r.channel) : src === "whatsapp" ? "whatsapp" : existing?.channel ?? null,
              latest_prompt:
                typeof meta.latest_prompt === "string"
                  ? meta.latest_prompt
                  : existing?.latest_prompt ?? null,
              message_count:
                typeof meta.message_count === "number"
                  ? meta.message_count
                  : existing?.message_count,
              search_text: existing?.search_text,
            },
            nextMessagesByConv[rid] || [],
          ),
        );
      }
    }
  }

  if (waSyncPayload && Array.isArray(waSyncPayload.conversations)) {
    const syncMsgsMap = waSyncPayload.messagesByConv || {};
    for (const wc of waSyncPayload.conversations) {
      if (!wc?.id) continue;
      const cid = String(wc.id);
      const wUpdated = String(wc.updated_at || new Date(0).toISOString());
      if (isSuppressed(cid, wUpdated)) continue;

      const rawMsgs = Array.isArray(syncMsgsMap[cid]) ? syncMsgsMap[cid] : [];
      if (rawMsgs.length > 0) {
        const mappedMsgs: CebaChatMessage[] = rawMsgs.map((m: any) => ({
          id: String(m.id || crypto.randomUUID()),
          role: m.role === "assistant" ? "assistant" : "user",
          content: String(m.content || ""),
          created_at: m.created_at,
          source_channel: m.source_channel ? String(m.source_channel) : "whatsapp",
        }));
        const existingLocal = nextMessagesByConv[cid] || [];
        if (mappedMsgs.length >= existingLocal.length) {
          nextMessagesByConv[cid] = mappedMsgs;
        }
      }

      const existing = merged.get(cid);
      const remoteTs = new Date(wUpdated).getTime();
      const localTs = existing ? new Date(existing.updated_at || 0).getTime() : -1;
      const msgsForConv = nextMessagesByConv[cid] || [];
      if (!existing || remoteTs >= localTs || (wc.message_count || 0) >= (existing.message_count || 0)) {
        merged.set(
          cid,
          enrichConversationMetadata(
            {
              id: cid,
              title: String(wc.title || existing?.title || "WhatsApp CEBA Chat"),
              updated_at: wc.updated_at || new Date().toISOString(),
              source: "whatsapp",
              channel: "whatsapp",
              latest_prompt:
                typeof wc.latest_prompt === "string" ? wc.latest_prompt : existing?.latest_prompt ?? null,
              message_count:
                typeof wc.message_count === "number" ? wc.message_count : existing?.message_count,
              search_text: typeof wc.search_text === "string" ? wc.search_text : existing?.search_text,
            },
            msgsForConv,
          ),
        );
      }
    }
  }

  const sorted = Array.from(merged.values())
    .map((c) => enrichConversationMetadata(c, nextMessagesByConv[c.id] || []))
    .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())
    .slice(0, MAX_CONVERSATIONS);

  writeLocal(scopeKey, {
    ...local,
    conversations: sorted,
    messagesByConv: nextMessagesByConv,
    deletedIds: Array.from(deletedSet),
    clearedBefore: clearedTs > 0 ? new Date(clearedTs).toISOString() : local.clearedBefore || null,
  });
  return sorted;
}

/**
 * Load all messages for a conversation, preferring Supabase when available,
 * then the WhatsApp history sync endpoint, and falling back to localStorage.
 */
export async function loadCebaMessages(
  conversationId: string,
  userId?: string | null,
  deviceId?: string | null,
): Promise<CebaChatMessage[]> {
  const scopeKey = getScopeKey(userId, deviceId);
  const local = readLocal(scopeKey);
  const localMessages = local.messagesByConv[conversationId] || [];

  const sb = getActiveSupabase();
  if (sb) {
    try {
      let res = await (sb as any)
        .from("chat_messages")
        .select("id, role, content, created_at, source_channel")
        .eq("conversation_id", conversationId)
        .order("created_at", { ascending: true });

      if (res.error) {
        res = await (sb as any)
          .from("chat_messages")
          .select("id, role, content, created_at")
          .eq("conversation_id", conversationId)
          .order("created_at", { ascending: true });
      }

      if (!res.error && Array.isArray(res.data) && res.data.length > 0) {
        const mapped: CebaChatMessage[] = res.data.map((m: any) => ({
          id: String(m.id),
          role: m.role === "assistant" ? "assistant" : "user",
          content: String(m.content || ""),
          created_at: m.created_at,
          source_channel: m.source_channel ? String(m.source_channel) : null,
        }));
        local.messagesByConv[conversationId] = mapped;
        writeLocal(scopeKey, local);
        return mapped;
      }
    } catch {
      // Fall back to backend WhatsApp history / local messages
    }
  }

  if (localMessages.length === 0 && userId) {
    try {
      const waPayload = await apiGet<{ messagesByConv?: Record<string, any[]> }>(
        `/ceba/history/whatsapp?conversation_id=${encodeURIComponent(conversationId)}`,
      );
      const raw = waPayload?.messagesByConv?.[conversationId];
      if (Array.isArray(raw) && raw.length > 0) {
        const mapped: CebaChatMessage[] = raw.map((m: any) => ({
          id: String(m.id || crypto.randomUUID()),
          role: m.role === "assistant" ? "assistant" : "user",
          content: String(m.content || ""),
          created_at: m.created_at,
          source_channel: m.source_channel ? String(m.source_channel) : "whatsapp",
        }));
        local.messagesByConv[conversationId] = mapped;
        writeLocal(scopeKey, local);
        return mapped;
      }
    } catch {
      // Fall back to local messages
    }
  }

  return localMessages;
}

/**
 * Create a new conversation immediately in localStorage (guaranteed UUID) and
 * best-effort persist to Supabase. Never fails the user's chat flow.
 */
export async function createCebaConversation(
  title: string,
  userId?: string | null,
  deviceId?: string | null,
): Promise<CebaConversation> {
  const scopeKey = getScopeKey(userId, deviceId);
  const now = new Date().toISOString();
  const cleanTitle = title.trim() || "New conversation";
  const conv: CebaConversation = {
    id: crypto.randomUUID(),
    title: cleanTitle,
    updated_at: now,
    source: "web",
    channel: "web",
    latest_prompt: makeSnippet(cleanTitle),
    message_count: 0,
    search_text: cleanTitle.toLowerCase(),
  };

  const local = readLocal(scopeKey);
  local.conversations = [conv, ...local.conversations.filter((c) => c.id !== conv.id)];
  local.messagesByConv[conv.id] = local.messagesByConv[conv.id] || [];
  writeLocal(scopeKey, local);

  const sb = getActiveSupabase();
  if (sb) {
    try {
      const fullPayload: Record<string, any> = {
        id: conv.id,
        device_id: userId ? scopeKey : deviceId || scopeKey,
        title: cleanTitle,
        updated_at: now,
        source: "web",
        channel: "web",
        ...(userId ? { user_id: userId } : {}),
      };
      const res = await (sb as any).from("conversations").insert(fullPayload);
      if (res?.error) {
        await (sb as any).from("conversations").insert({
          id: conv.id,
          device_id: userId ? scopeKey : deviceId || scopeKey,
          title: cleanTitle,
          updated_at: now,
          ...(userId ? { user_id: userId } : {}),
        });
      }
    } catch {
      // Non-blocking: already persisted locally
    }
  }

  return conv;
}

/**
 * Append a message to a conversation in localStorage and sync to Supabase.
 */
export async function saveCebaMessage(
  conversationId: string,
  role: "user" | "assistant",
  content: string,
  userId?: string | null,
  deviceId?: string | null,
): Promise<void> {
  const scopeKey = getScopeKey(userId, deviceId);
  const now = new Date().toISOString();
  const msg: CebaChatMessage = {
    id: crypto.randomUUID(),
    role,
    content,
    created_at: now,
    source_channel: "web",
  };

  const local = readLocal(scopeKey);
  const existingMsgs = local.messagesByConv[conversationId] || [];
  const nextMsgs = [...existingMsgs, msg];
  local.messagesByConv[conversationId] = nextMsgs;
  local.conversations = local.conversations.map((c) =>
    c.id === conversationId
      ? enrichConversationMetadata(
          {
            ...c,
            updated_at: now,
            ...(role === "user" ? { latest_prompt: makeSnippet(content) } : {}),
          },
          nextMsgs,
        )
      : c,
  );
  writeLocal(scopeKey, local);

  const sb = getActiveSupabase();
  if (sb) {
    try {
      const msgRes = await (sb as any)
        .from("chat_messages")
        .insert({ id: msg.id, conversation_id: conversationId, role, content, source_channel: "web" });
      if (msgRes?.error) {
        await (sb as any)
          .from("chat_messages")
          .insert({ id: msg.id, conversation_id: conversationId, role, content });
      }
      await (sb as any)
        .from("conversations")
        .update({ updated_at: now })
        .eq("id", conversationId);
    } catch {
      // Non-blocking: already persisted locally
    }
  }
}

export async function renameCebaConversation(
  conversationId: string,
  newTitle: string,
  userId?: string | null,
  deviceId?: string | null,
): Promise<void> {
  const scopeKey = getScopeKey(userId, deviceId);
  const clean = newTitle.trim();
  if (!clean) return;

  const local = readLocal(scopeKey);
  local.conversations = local.conversations.map((c) =>
    c.id === conversationId ? { ...c, title: clean } : c,
  );
  writeLocal(scopeKey, local);

  const sb = getActiveSupabase();
  if (sb) {
    try {
      const updateQuery = (sb as any).from("conversations").update({ title: clean }).eq("id", conversationId);
      await (userId ? updateQuery.eq("user_id", userId) : updateQuery);
    } catch {
      // Non-blocking
    }
  }
}

export async function deleteCebaConversation(
  conversationId: string,
  userId?: string | null,
  deviceId?: string | null,
): Promise<void> {
  // Remove from every local scope and record a tombstone so remote rows never resurrect it
  for (const key of getAllScopeKeys(userId, deviceId)) {
    const local = readLocal(key);
    const deletedSet = new Set(local.deletedIds || []);
    deletedSet.add(conversationId);
    local.deletedIds = Array.from(deletedSet);
    local.conversations = local.conversations.filter((c) => c.id !== conversationId);
    delete local.messagesByConv[conversationId];
    writeLocal(key, local);
  }

  if (userId) {
    void apiDelete(`/ceba/history/${encodeURIComponent(conversationId)}`).catch(() => {});
  }

  const clients = [supabaseBeeYield, supabase].filter((c, i, arr) => Boolean(c) && arr.indexOf(c) === i);
  for (const sb of clients) {
    try {
      await (sb as any).from("chat_messages").delete().eq("conversation_id", conversationId);
      const delQuery = (sb as any).from("conversations").delete().eq("id", conversationId);
      await (userId ? delQuery.eq("user_id", userId) : delQuery);
    } catch {
      // Tombstone guarantees deleted chat never reappears even if remote RLS rejects delete
    }
  }
}

export async function clearAllCebaConversations(
  userId?: string | null,
  deviceId?: string | null,
): Promise<void> {
  const clearedAt = new Date().toISOString();
  const idsToDelete = new Set<string>();

  for (const key of getAllScopeKeys(userId, deviceId)) {
    const local = readLocal(key);
    const deletedSet = new Set(local.deletedIds || []);
    for (const c of local.conversations) {
      if (c?.id) {
        deletedSet.add(c.id);
        idsToDelete.add(c.id);
      }
    }
    writeLocal(key, {
      conversations: [],
      messagesByConv: {},
      deletedIds: Array.from(deletedSet),
      clearedBefore: clearedAt,
    });
  }

  if (userId) {
    void apiDelete(`/ceba/history?before=${encodeURIComponent(clearedAt)}`).catch(() => {});
  }

  const clients = [supabaseBeeYield, supabase].filter((c, i, arr) => Boolean(c) && arr.indexOf(c) === i);
  const idList = Array.from(idsToDelete);
  for (const sb of clients) {
    try {
      if (idList.length > 0) {
        await (sb as any).from("chat_messages").delete().in("conversation_id", idList);
        const delIds = (sb as any).from("conversations").delete().in("id", idList);
        await (userId ? delIds.eq("user_id", userId) : delIds);
      }
      if (userId) {
        await (sb as any).from("conversations").delete().eq("user_id", userId);
      } else if (deviceId) {
        await (sb as any).from("conversations").delete().eq("device_id", deviceId);
      }
    } catch {
      // Tombstones + clearedBefore ensure cleared history stays completely gone
    }
  }
}
