import { supabase } from "@/integrations/supabase/client";
import { supabaseBeeYield } from "@/lib/supabase";

export interface CebaConversation {
  id: string;
  title: string;
  updated_at: string;
}

export interface CebaChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  created_at?: string;
}

interface StoredHistory {
  conversations: CebaConversation[];
  messagesByConv: Record<string, CebaChatMessage[]>;
}

const STORAGE_PREFIX = "ceba_ai_history_v2_";
const MAX_CONVERSATIONS = 50;

function getStorageKey(scopeKey: string): string {
  return `${STORAGE_PREFIX}${scopeKey || "guest"}`;
}

function getActiveSupabase() {
  return supabaseBeeYield || supabase;
}

function readLocal(scopeKey: string): StoredHistory {
  if (typeof window === "undefined") {
    return { conversations: [], messagesByConv: {} };
  }
  try {
    const raw = localStorage.getItem(getStorageKey(scopeKey));
    if (!raw) return { conversations: [], messagesByConv: {} };
    const parsed = JSON.parse(raw);
    return {
      conversations: Array.isArray(parsed?.conversations) ? parsed.conversations : [],
      messagesByConv:
        parsed?.messagesByConv && typeof parsed.messagesByConv === "object"
          ? parsed.messagesByConv
          : {},
    };
  } catch {
    return { conversations: [], messagesByConv: {} };
  }
}

function writeLocal(scopeKey: string, state: StoredHistory): void {
  if (typeof window === "undefined") return;
  try {
    const trimmedConvs = [...state.conversations]
      .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())
      .slice(0, MAX_CONVERSATIONS);
    const keepIds = new Set(trimmedConvs.map((c) => c.id));
    const trimmedMsgs: Record<string, CebaChatMessage[]> = {};
    for (const [cid, msgs] of Object.entries(state.messagesByConv)) {
      if (keepIds.has(cid)) trimmedMsgs[cid] = msgs;
    }
    localStorage.setItem(
      getStorageKey(scopeKey),
      JSON.stringify({ conversations: trimmedConvs, messagesByConv: trimmedMsgs }),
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
  return [...local.conversations].sort(
    (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime(),
  );
}

/**
 * Load conversations from both Supabase (scoped by user_id or device_id) and
 * per-user localStorage, merging by id with newest `updated_at` winning.
 */
export async function listCebaConversations(
  userId?: string | null,
  deviceId?: string | null,
): Promise<CebaConversation[]> {
  const scopeKey = getScopeKey(userId, deviceId);
  const local = readLocal(scopeKey);
  const merged = new Map<string, CebaConversation>();

  for (const c of local.conversations) {
    if (c?.id) merged.set(c.id, c);
  }

  const sb = getActiveSupabase();
  if (sb && (userId || deviceId)) {
    try {
      let rows: any[] | null = null;
      if (userId) {
        const res = await (sb as any)
          .from("conversations")
          .select("id, title, updated_at")
          .eq("user_id", userId)
          .order("updated_at", { ascending: false })
          .limit(MAX_CONVERSATIONS);
        if (!res.error && Array.isArray(res.data)) {
          rows = res.data;
        }
      }
      if (!rows && deviceId) {
        const res = await (sb as any)
          .from("conversations")
          .select("id, title, updated_at")
          .eq("device_id", deviceId)
          .order("updated_at", { ascending: false })
          .limit(MAX_CONVERSATIONS);
        if (!res.error && Array.isArray(res.data)) {
          rows = res.data;
        }
      }
      if (Array.isArray(rows)) {
        for (const r of rows) {
          if (!r?.id) continue;
          const existing = merged.get(r.id);
          const remoteTs = new Date(r.updated_at || 0).getTime();
          const localTs = existing ? new Date(existing.updated_at || 0).getTime() : -1;
          if (!existing || remoteTs >= localTs) {
            merged.set(r.id, {
              id: String(r.id),
              title: String(r.title || "Untitled chat"),
              updated_at: r.updated_at || new Date().toISOString(),
            });
          }
        }
      }
    } catch {
      // Non-blocking: local history remains available
    }
  }

  const sorted = Array.from(merged.values())
    .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())
    .slice(0, MAX_CONVERSATIONS);

  writeLocal(scopeKey, { ...local, conversations: sorted });
  return sorted;
}

/**
 * Load all messages for a conversation, preferring Supabase when available and
 * falling back seamlessly to per-user localStorage.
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
      const { data, error } = await (sb as any)
        .from("chat_messages")
        .select("id, role, content, created_at")
        .eq("conversation_id", conversationId)
        .order("created_at", { ascending: true });

      if (!error && Array.isArray(data) && data.length > 0) {
        const mapped: CebaChatMessage[] = data.map((m: any) => ({
          id: String(m.id),
          role: m.role === "assistant" ? "assistant" : "user",
          content: String(m.content || ""),
          created_at: m.created_at,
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
        device_id: deviceId || scopeKey,
        title: cleanTitle,
        updated_at: now,
        ...(userId ? { user_id: userId } : {}),
      };
      const { error } = await (sb as any).from("conversations").insert(fullPayload);
      if (error && userId) {
        const { user_id: _omit, ...deviceOnly } = fullPayload;
        await (sb as any).from("conversations").insert(deviceOnly);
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
  };

  const local = readLocal(scopeKey);
  const existingMsgs = local.messagesByConv[conversationId] || [];
  local.messagesByConv[conversationId] = [...existingMsgs, msg];
  local.conversations = local.conversations.map((c) =>
    c.id === conversationId ? { ...c, updated_at: now } : c,
  );
  writeLocal(scopeKey, local);

  const sb = getActiveSupabase();
  if (sb) {
    try {
      await (sb as any)
        .from("chat_messages")
        .insert({ id: msg.id, conversation_id: conversationId, role, content });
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
      await (sb as any).from("conversations").update({ title: clean }).eq("id", conversationId);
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
  const scopeKey = getScopeKey(userId, deviceId);
  const local = readLocal(scopeKey);
  local.conversations = local.conversations.filter((c) => c.id !== conversationId);
  delete local.messagesByConv[conversationId];
  writeLocal(scopeKey, local);

  const sb = getActiveSupabase();
  if (sb) {
    try {
      await (sb as any).from("chat_messages").delete().eq("conversation_id", conversationId);
      await (sb as any).from("conversations").delete().eq("id", conversationId);
    } catch {
      // Non-blocking
    }
  }
}
