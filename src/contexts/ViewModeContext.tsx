import React, { createContext, useCallback, useContext, useMemo, useState, ReactNode } from 'react';

export type ViewMode = 'field' | 'pro';

export const VIEW_MODE_STORAGE_KEY = 'beeyield_view_mode';

export interface ViewModeContextValue {
  viewMode: ViewMode;
  setViewMode: (mode: ViewMode) => void;
  toggleViewMode: () => void;
  isFieldView: boolean;
  isProView: boolean;
}

const DEFAULT_FALLBACK_VALUE: ViewModeContextValue = {
  viewMode: 'field',
  setViewMode: () => {},
  toggleViewMode: () => {},
  isFieldView: true,
  isProView: false,
};

const ViewModeContext = createContext<ViewModeContextValue | undefined>(undefined);

function readStoredViewMode(): ViewMode {
  if (typeof window === 'undefined') return 'field';
  try {
    const stored = window.localStorage?.getItem(VIEW_MODE_STORAGE_KEY);
    if (stored === 'field' || stored === 'pro') {
      return stored;
    }
  } catch {
    // Storage may be unavailable in restricted contexts; default safely to 'field'.
  }
  return 'field';
}

function persistViewMode(mode: ViewMode): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage?.setItem(VIEW_MODE_STORAGE_KEY, mode);
  } catch {
    // Ignore storage write errors (private mode / quota).
  }
}

export const ViewModeProvider: React.FC<{ children: ReactNode; defaultMode?: ViewMode }> = ({
  children,
  defaultMode,
}) => {
  const [viewMode, setViewModeState] = useState<ViewMode>(() => {
    const stored = readStoredViewMode();
    if (defaultMode && typeof window !== 'undefined') {
      try {
        const raw = window.localStorage?.getItem(VIEW_MODE_STORAGE_KEY);
        if (raw !== 'field' && raw !== 'pro') return defaultMode;
      } catch {
        return defaultMode;
      }
    }
    return stored;
  });

  const setViewMode = useCallback((mode: ViewMode) => {
    const next: ViewMode = mode === 'pro' ? 'pro' : 'field';
    setViewModeState(next);
    persistViewMode(next);
  }, []);

  const toggleViewMode = useCallback(() => {
    setViewModeState((prev) => {
      const next: ViewMode = prev === 'field' ? 'pro' : 'field';
      persistViewMode(next);
      return next;
    });
  }, []);

  const value = useMemo<ViewModeContextValue>(
    () => ({
      viewMode,
      setViewMode,
      toggleViewMode,
      isFieldView: viewMode === 'field',
      isProView: viewMode === 'pro',
    }),
    [viewMode, setViewMode, toggleViewMode],
  );

  return <ViewModeContext.Provider value={value}>{children}</ViewModeContext.Provider>;
};

export function useViewMode(): ViewModeContextValue {
  const context = useContext(ViewModeContext);
  if (context === undefined) {
    return DEFAULT_FALLBACK_VALUE;
  }
  return context;
}
