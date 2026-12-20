import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, ArrowRight, FileBarChart, Hexagon, MapPin, Search, Shield, X } from 'lucide-react';
import { BEEYIELD_NAV_GROUPS, type BeeYieldNavEntry } from '@/config/beeyieldNavigation';
import { useBeeYieldWorkspace } from '@/contexts/BeeYieldWorkspaceContext';
import { cn } from '@/lib/utils';

interface DashboardCommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  activeTab: string;
  onTabChange: (tab: string, message?: string, action?: string) => void;
}

export const DashboardCommandPalette: React.FC<DashboardCommandPaletteProps> = ({
  open,
  onOpenChange,
  activeTab,
  onTabChange,
}) => {
  const workspace = useBeeYieldWorkspace();
  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  // Global Ctrl+K / Cmd+K shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onOpenChange(!open);
      } else if (e.key === 'Escape' && open) {
        onOpenChange(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onOpenChange]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIdx(0);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  type PaletteAction = {
    key: string;
    group: string;
    label: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string }>;
    isActive?: boolean;
    onSelect: () => void;
  };

  const actions = useMemo<PaletteAction[]>(() => {
    const q = query.trim().toLowerCase();
    const list: PaletteAction[] = [];

    // 0. Quick Biological Intelligence & System Commands
    const quickCommands: Array<{
      key: string;
      label: string;
      subtitle: string;
      tab: string;
      icon: React.ComponentType<{ className?: string }>;
      keywords: string[];
    }> = [
      {
        key: 'quick-swarm-governance',
        label: 'Swarm Governance',
        subtitle: 'Inspect Overall Supervisor, Swarm Supervisors, Assistants & Mid/Senior roles',
        tab: 'about-ai',
        icon: Shield,
        keywords: ['swarm', 'governance', 'supervisor', 'assistant', 'about', 'ai', 'roles', 'hierarchy'],
      },
      {
        key: 'quick-system-diagnostics',
        label: 'System & Model Diagnostics',
        subtitle: 'View live Vision, Acoustic quarantine/PAM, Satellite EO & Ceba training readiness',
        tab: 'home',
        icon: Activity,
        keywords: ['system', 'diagnostics', 'models', 'vision', 'acoustic', 'satellite', 'status', 'health'],
      },
      {
        key: 'quick-exports-daily-updates',
        label: 'Exports & Daily Updates',
        subtitle: 'Export CSV/JSON snapshots, scheduled reports & Ceba training updates',
        tab: 'reports-exports',
        icon: FileBarChart,
        keywords: ['export', 'exports', 'daily', 'updates', 'json', 'csv', 'reports', 'ceba', 'manifest'],
      },
    ];

    for (const cmd of quickCommands) {
      const hay = `${cmd.label} ${cmd.subtitle} ${cmd.keywords.join(' ')}`.toLowerCase();
      if (!q || hay.includes(q)) {
        list.push({
          key: cmd.key,
          group: 'Quick Actions',
          label: cmd.label,
          subtitle: cmd.subtitle,
          icon: cmd.icon,
          isActive: activeTab === cmd.tab,
          onSelect: () => {
            onTabChange(cmd.tab);
            onOpenChange(false);
          },
        });
      }
    }

    // 1. All canonical tools/views
    for (const group of BEEYIELD_NAV_GROUPS) {
      for (const item of group.items) {
        const haystack = [
          item.label,
          item.description,
          item.id,
          group.label,
          ...(item.keywords || []),
          ...(item.aliases || []),
        ]
          .join(' ')
          .toLowerCase();
        if (!q || haystack.includes(q)) {
          list.push({
            key: `tool-${item.id}`,
            group: group.label,
            label: item.label,
            subtitle: item.description,
            icon: item.icon,
            isActive: activeTab === item.id,
            onSelect: () => {
              onTabChange(item.id);
              onOpenChange(false);
            },
          });
        }
      }
    }

    // 2. Live User Apiaries
    if (workspace?.apiaries?.length) {
      for (const ap of workspace.apiaries) {
        const hay = `${ap.name} ${ap.location_name || ''} apiary station`.toLowerCase();
        if (!q || hay.includes(q)) {
          list.push({
            key: `apiary-${ap.id}`,
            group: 'Switch Active Apiary',
            label: ap.name,
            subtitle: ap.location_name || 'Set as active workspace apiary',
            icon: MapPin,
            isActive: workspace.selectedApiaryId === ap.id,
            onSelect: () => {
              workspace.setSelectedApiaryId(ap.id);
              onOpenChange(false);
            },
          });
        }
      }
    }

    // 3. Live User Hives (capped to top 12 matches for speed)
    if (workspace?.hives?.length) {
      let hiveCount = 0;
      for (const hive of workspace.hives) {
        if (hiveCount >= 12) break;
        const label = hive.hive_code || hive.name || `Hive ${hive.id.slice(0, 6)}`;
        const hay = `${label} ${hive.apiary_name || ''} ${hive.status || ''} hive colony`.toLowerCase();
        if (!q || hay.includes(q)) {
          hiveCount += 1;
          list.push({
            key: `hive-${hive.id}`,
            group: 'Focus Hive Colony',
            label,
            subtitle: `${hive.apiary_name || 'Managed Apiary'} · ${hive.status || 'Active'}`,
            icon: Hexagon,
            isActive: workspace.selectedHiveId === hive.id,
            onSelect: () => {
              workspace.setSelectedHiveId(hive.id);
              onOpenChange(false);
            },
          });
        }
      }
    }

    return list;
  }, [query, activeTab, onTabChange, onOpenChange, workspace]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [query]);

  if (!open) return null;

  const grouped = actions.reduce<Record<string, PaletteAction[]>>((acc, act) => {
    (acc[act.group] ||= []).push(act);
    return acc;
  }, {});

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIdx((i) => Math.min(Math.max(actions.length - 1, 0), i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIdx((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter' && actions[selectedIdx]) {
      e.preventDefault();
      actions[selectedIdx].onSelect();
    }
  };

  let runningIndex = -1;

  return (
    <div
      className="fixed inset-0 z-[150] flex items-start justify-center bg-black/50 backdrop-blur-xs px-3 pt-[10vh]"
      onClick={() => onOpenChange(false)}
      role="dialog"
      aria-modal="true"
      aria-label="BeeYield Command Palette"
    >
      <div
        className="w-full max-w-2xl rounded-2xl border border-border bg-white dark:bg-card shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center gap-2.5 px-4 py-3.5 border-b border-border bg-[#FAF8F3] dark:bg-muted/30">
          <Search className="w-4 h-4 text-[#1B9157] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to any BeeYield tool, apiary, or hive..."
            aria-label="Search tools, apiaries, and hives"
            className="flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground outline-none"
          />
          <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded bg-white dark:bg-muted border border-border text-xs font-mono text-muted-foreground">
            ESC
          </kbd>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="p-1 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer"
            aria-label="Close command palette"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[62vh] overflow-y-auto custom-scrollbar p-2.5 space-y-3">
          {actions.length === 0 ? (
            <p className="py-10 text-center text-xs text-muted-foreground">
              No tool, apiary, or hive matches “{query}”.
            </p>
          ) : (
            Object.entries(grouped).map(([groupLabel, groupItems]) => (
              <div key={groupLabel} className="space-y-0.5">
                <p className="px-2.5 py-1 text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                  {groupLabel}
                </p>
                {groupItems.map((act) => {
                  runningIndex += 1;
                  const idx = runningIndex;
                  const Icon = act.icon;
                  const highlighted = idx === selectedIdx;
                  return (
                    <button
                      key={act.key}
                      type="button"
                      onMouseEnter={() => setSelectedIdx(idx)}
                      onClick={act.onSelect}
                      className={cn(
                        'w-full flex items-center gap-3 px-3 py-2 rounded-xl text-left transition-colors cursor-pointer',
                        highlighted
                          ? 'bg-emerald-50 dark:bg-emerald-500/15 text-foreground'
                          : 'text-foreground/90 hover:bg-neutral-50 dark:hover:bg-muted/60',
                      )}
                    >
                      <div className="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 flex items-center justify-center shrink-0">
                        <Icon className="w-3.5 h-3.5 text-[#1B9157] dark:text-emerald-400" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold truncate">{act.label}</span>
                          {act.isActive && (
                            <span className="px-1.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-400 text-xs font-bold">
                              Active
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground truncate">{act.subtitle}</p>
                      </div>
                      <ArrowRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        <div className="px-4 py-2.5 border-t border-border bg-[#FAF8F3] dark:bg-muted/20 flex items-center justify-between text-xs text-muted-foreground">
          <span>↑↓ Navigate · ↵ Open · Esc Close</span>
          <span className="font-medium text-foreground/80">
            {workspace?.selectedApiary ? `Apiary: ${workspace.selectedApiary.name}` : 'All Apiaries'}
            {workspace?.selectedHive ? ` · Hive: ${workspace.selectedHive.hive_code || workspace.selectedHive.name}` : ''}
          </span>
        </div>
      </div>
    </div>
  );
};

export type { BeeYieldNavEntry };
