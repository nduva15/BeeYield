import { useEffect, useRef, useState } from "react";
import { MessageCircle, MessageSquare, Trash2, Plus, Pencil, Check, X, Search } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import type { CebaConversation } from "@/lib/ceba-chat-history";

export type Conversation = CebaConversation;

type SourceFilter = "all" | "web" | "whatsapp";

interface ChatHistoryProps {
  conversations: Conversation[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onNew: () => void;
  onDelete: (id: string) => void;
  onClearAll?: () => void;
  onRename: (id: string, newTitle: string) => void;
  isOpen: boolean;
  onClose: () => void;
  align?: "left" | "right";
}

function isWhatsAppConv(c: Conversation): boolean {
  return c.source === "whatsapp" || c.channel === "whatsapp";
}

export default function ChatHistory({
  conversations,
  activeId,
  onSelect,
  onNew,
  onDelete,
  onClearAll,
  onRename,
  isOpen,
  onClose,
  align = "left",
}: ChatHistoryProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>("all");
  const [deleteConfirm, setDeleteConfirm] = useState<{ id: string; title: string } | null>(null);
  const [clearAllConfirm, setClearAllConfirm] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (dropdownRef.current?.contains(target)) return;
      if (target.closest("[data-ceba-history-trigger]")) return;
      if (target.closest('[role="alertdialog"]')) return;
      onClose();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !deleteConfirm && !clearAllConfirm) {
        onClose();
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose, deleteConfirm, clearAllConfirm]);

  if (!isOpen) return null;

  const whatsappCount = conversations.filter(isWhatsAppConv).length;
  const webCount = conversations.length - whatsappCount;
  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredConversations = conversations.filter((c) => {
    const isWa = isWhatsAppConv(c);
    if (sourceFilter === "whatsapp" && !isWa) return false;
    if (sourceFilter === "web" && isWa) return false;
    if (!normalizedQuery) return true;
    const haystacks = [c.title, c.latest_prompt || "", c.search_text || ""];
    return haystacks.some((h) => h.toLowerCase().includes(normalizedQuery));
  });

  const handleDeleteClick = (e: React.MouseEvent, c: Conversation) => {
    e.stopPropagation();
    setDeleteConfirm({ id: c.id, title: c.title });
  };

  const confirmDelete = () => {
    if (deleteConfirm) {
      onDelete(deleteConfirm.id);
      setDeleteConfirm(null);
    }
  };

  const startEdit = (c: Conversation) => {
    setEditingId(c.id);
    setEditTitle(c.title);
  };

  const confirmEdit = () => {
    if (editingId && editTitle.trim()) {
      onRename(editingId, editTitle.trim());
    }
    setEditingId(null);
    setEditTitle("");
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditTitle("");
  };

  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 1) return "Just now";
    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    if (diffDays < 7) return `${diffDays}d ago`;
    return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  };

  return (
    <>
      <div
        ref={dropdownRef}
        role="menu"
        aria-label="Chat History"
        className={`absolute top-full mt-2 ${
          align === "right" ? "right-0" : "left-0"
        } z-40 w-80 sm:w-96 max-w-[min(24rem,calc(100vw-2rem))] max-h-[min(32rem,70vh)] rounded-2xl bg-card border border-border flex flex-col shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-150`}
      >
        <div className="px-3.5 py-3 border-b border-border flex items-center justify-between gap-2 bg-muted/30">
          <h2 className="font-sans font-bold text-foreground text-xs sm:text-sm">Chat History</h2>
          <div className="flex items-center gap-1.5">
            {onClearAll && conversations.length > 0 && (
              <button
                type="button"
                onClick={() => setClearAllConfirm(true)}
                className="flex items-center gap-1 text-xs px-2 py-1 rounded-lg border border-destructive/30 text-destructive hover:bg-destructive/10 font-medium transition-all"
                title="Clear all chats"
              >
                <Trash2 className="w-3 h-3" />
                Clear
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onNew();
                onClose();
              }}
              className="flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg bg-primary text-primary-foreground font-semibold hover:opacity-90 transition-all"
            >
              <Plus className="w-3 h-3" />
              New
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
              aria-label="Close history"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="px-3 py-2 border-b border-border space-y-2">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
            <Input
              placeholder="Search web & WhatsApp prompts..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-8 pl-8 text-xs bg-muted border-border"
            />
          </div>
          <div className="flex items-center gap-1.5">
            {(
              [
                { id: "all", label: `All (${conversations.length})` },
                { id: "web", label: `Web (${webCount})` },
                { id: "whatsapp", label: `WhatsApp (${whatsappCount})` },
              ] as const
            ).map((pill) => {
              const active = sourceFilter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setSourceFilter(pill.id)}
                  className={`px-2 py-0.5 rounded-full text-[11px] font-medium border transition-colors ${
                    active
                      ? pill.id === "whatsapp"
                        ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/40"
                        : "bg-primary/15 text-foreground border-primary/40"
                      : "bg-muted/50 text-muted-foreground border-border hover:text-foreground"
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto custom-scroll p-2 space-y-1">
          {filteredConversations.length === 0 && (
            <p className="text-xs text-muted-foreground text-center py-8">
              {searchQuery
                ? "No matching conversations"
                : sourceFilter === "whatsapp"
                  ? "No WhatsApp CEBA conversations yet"
                  : "No conversations yet"}
            </p>
          )}
          {filteredConversations.map((c) => {
            const isWa = isWhatsAppConv(c);
            const showPreview =
              Boolean(c.latest_prompt) &&
              c.latest_prompt!.trim().toLowerCase() !== c.title.trim().toLowerCase().replace(/…$/, "");

            return (
              <div
                key={c.id}
                className={`group flex items-start gap-2 px-3 py-2 rounded-xl cursor-pointer transition-all text-sm ${
                  c.id === activeId
                    ? "bg-primary/10 text-foreground border border-primary/30"
                    : "hover:bg-muted text-muted-foreground hover:text-foreground"
                }`}
                onClick={() => {
                  if (editingId !== c.id) {
                    onSelect(c.id);
                    onClose();
                  }
                }}
              >
                {isWa ? (
                  <MessageCircle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5 text-emerald-500" />
                ) : (
                  <MessageSquare className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
                )}

                {editingId === c.id ? (
                  <div className="flex-1 flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                    <input
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") confirmEdit();
                        if (e.key === "Escape") cancelEdit();
                      }}
                      className="flex-1 text-xs bg-muted border border-border rounded px-1.5 py-0.5 outline-none focus:border-primary/50 text-foreground"
                      autoFocus
                    />
                    <button type="button" onClick={confirmEdit} className="text-primary hover:text-primary/80 p-0.5" title="Save">
                      <Check className="w-3 h-3" />
                    </button>
                    <button type="button" onClick={cancelEdit} className="text-muted-foreground hover:text-foreground p-0.5" title="Cancel">
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="flex-1 min-w-0">
                      <span className="block truncate text-xs font-medium text-foreground">{c.title}</span>
                      {showPreview && (
                        <span className="block truncate text-[11px] text-muted-foreground/85 mt-0.5">
                          {c.latest_prompt}
                        </span>
                      )}
                      <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                        <span className="text-[11px] text-muted-foreground/70">{formatDate(c.updated_at)}</span>
                        {isWa && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                            WhatsApp
                          </span>
                        )}
                        {typeof c.message_count === "number" && c.message_count > 0 && (
                          <span className="text-[10px] text-muted-foreground/60">
                            · {c.message_count} msg{c.message_count === 1 ? "" : "s"}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-all">
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); startEdit(c); }}
                        className="text-muted-foreground hover:text-foreground p-0.5"
                        title="Rename"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => handleDeleteClick(e, c)}
                        className="text-muted-foreground hover:text-destructive p-0.5"
                        title="Delete"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <AlertDialog open={!!deleteConfirm} onOpenChange={(open) => !open && setDeleteConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete conversation?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete "{deleteConfirm?.title}" and all its messages. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={clearAllConfirm} onOpenChange={(open) => !open && setClearAllConfirm(false)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Clear all Ceba AI chats?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently remove all {conversations.length} conversation{conversations.length === 1 ? "" : "s"} and their messages from your history. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setClearAllConfirm(false);
                onClearAll?.();
                onClose();
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Clear All
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
