import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { Apiary, Hive, IoTDevice, SensorReading } from '@/services/beeyieldService';
import { useSelectedApiary } from '@/hooks/useSelectedApiary';
import { syncGpsCoordinates } from '@/services/gpsSyncService';
import {
  dashboardCommandService,
  type DashboardSystemStatus,
} from '@/services/dashboardCommandService';
import { getLatestAiScans } from '@/lib/beeyield-ai-scan-sync';

const HIVE_STORAGE_KEY = 'beeyield_selected_hive_id';
const HIVE_EVENT_NAME = 'beeyield:selected-hive';

function readStoredHiveId(): string {
  if (typeof window === 'undefined') return '';
  return window.localStorage.getItem(HIVE_STORAGE_KEY) || '';
}

export interface BeeYieldWorkspaceContextValue {
  apiaries: Apiary[];
  hives: Hive[];
  devices: IoTDevice[];
  readings: SensorReading[];
  selectedApiaryId: string;
  selectedApiary: Apiary | null;
  setSelectedApiaryId: (id: string) => void;
  selectedHiveId: string;
  selectedHive: Hive | null;
  setSelectedHiveId: (id: string) => void;
  apiaryHives: Hive[];
  systemStatus: DashboardSystemStatus | null;
  refreshSystemStatus: () => Promise<void>;
  online: boolean;
  cachedAiScansCount: number;
  workspaceSynced: boolean;
}

const BeeYieldWorkspaceContext = createContext<BeeYieldWorkspaceContextValue | null>(null);

interface BeeYieldWorkspaceProviderProps {
  apiaries: Apiary[];
  hives: Hive[];
  devices: IoTDevice[];
  readings: SensorReading[];
  activeTab: string;
  userId?: string | null;
  children: React.ReactNode;
}

export const BeeYieldWorkspaceProvider: React.FC<BeeYieldWorkspaceProviderProps> = ({
  apiaries,
  hives,
  devices,
  readings,
  activeTab,
  userId,
  children,
}) => {
  const [selectedApiaryId, setSelectedApiaryRaw] = useSelectedApiary(apiaries[0]?.id);
  const [selectedHiveId, setSelectedHiveIdState] = useState<string>(() => readStoredHiveId());
  const [systemStatus, setSystemStatus] = useState<DashboardSystemStatus | null>(null);
  const [online, setOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [cachedAiScansCount, setCachedAiScansCount] = useState<number>(() => getLatestAiScans().length);
  const [workspaceSynced, setWorkspaceSynced] = useState<boolean>(false);
  const remoteHydratedRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);

  const selectedApiary = useMemo(() => {
    if (apiaries.length === 0) return null;
    return apiaries.find((a) => a.id === selectedApiaryId) || apiaries[0] || null;
  }, [apiaries, selectedApiaryId]);

  const apiaryHives = useMemo(() => {
    if (!selectedApiary) return hives;
    const matched = hives.filter(
      (h) =>
        h.apiary_id === selectedApiary.id ||
        (h.apiary_name && h.apiary_name.toLowerCase() === selectedApiary.name.toLowerCase()) ||
        (h.apiary?.name && h.apiary.name.toLowerCase() === selectedApiary.name.toLowerCase()),
    );
    return matched.length > 0 || apiaries.length > 1 ? matched : hives;
  }, [hives, selectedApiary, apiaries.length]);

  const selectedHive = useMemo(() => {
    if (!selectedHiveId) return null;
    return apiaryHives.find((h) => h.id === selectedHiveId) || hives.find((h) => h.id === selectedHiveId) || null;
  }, [apiaryHives, hives, selectedHiveId]);

  const persistRemotePrefs = useCallback(
    (next: { active_apiary_id?: string; active_hive_id?: string; last_active_tab?: string }) => {
      if (!userId || !online) return;
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
      }
      saveTimerRef.current = window.setTimeout(() => {
        void dashboardCommandService.saveWorkspacePrefs(next).then((saved) => {
          if (saved?.saved_remotely) setWorkspaceSynced(true);
        });
      }, 650);
    },
    [userId, online],
  );

  const setSelectedApiaryId = useCallback(
    (nextId: string) => {
      setSelectedApiaryRaw(nextId);
      const targetApiary = apiaries.find((a) => a.id === nextId);
      if (
        targetApiary &&
        typeof targetApiary.latitude === 'number' &&
        typeof targetApiary.longitude === 'number' &&
        Number.isFinite(targetApiary.latitude) &&
        Number.isFinite(targetApiary.longitude)
      ) {
        syncGpsCoordinates({
          latitude: targetApiary.latitude,
          longitude: targetApiary.longitude,
          apiaryId: targetApiary.id,
          apiaryName: targetApiary.name || targetApiary.location_name,
          source: 'apiary-select',
        });
      }
      // Clear selected hive if it does not belong to the newly chosen apiary
      if (selectedHiveId && nextId) {
        const hiveBelongs = hives.some((h) => h.id === selectedHiveId && h.apiary_id === nextId);
        if (!hiveBelongs) {
          setSelectedHiveIdState('');
          if (typeof window !== 'undefined') {
            window.localStorage.removeItem(HIVE_STORAGE_KEY);
            window.dispatchEvent(new CustomEvent(HIVE_EVENT_NAME, { detail: '' }));
          }
          persistRemotePrefs({ active_apiary_id: nextId, active_hive_id: '' });
          return;
        }
      }
      persistRemotePrefs({ active_apiary_id: nextId });
    },
    [apiaries, hives, persistRemotePrefs, selectedHiveId, setSelectedApiaryRaw],
  );

  const setSelectedHiveId = useCallback(
    (nextHiveId: string) => {
      setSelectedHiveIdState(nextHiveId);
      if (typeof window !== 'undefined') {
        if (nextHiveId) {
          window.localStorage.setItem(HIVE_STORAGE_KEY, nextHiveId);
        } else {
          window.localStorage.removeItem(HIVE_STORAGE_KEY);
        }
        window.dispatchEvent(new CustomEvent(HIVE_EVENT_NAME, { detail: nextHiveId }));
      }
      const targetHive = hives.find((h) => h.id === nextHiveId);
      if (targetHive?.apiary_id && targetHive.apiary_id !== selectedApiaryId) {
        setSelectedApiaryRaw(targetHive.apiary_id);
        persistRemotePrefs({ active_apiary_id: targetHive.apiary_id, active_hive_id: nextHiveId });
      } else {
        persistRemotePrefs({ active_hive_id: nextHiveId });
      }
    },
    [hives, persistRemotePrefs, selectedApiaryId, setSelectedApiaryRaw],
  );

  // Sync cross-tab hive storage events
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onStorage = () => {
      setSelectedHiveIdState(readStoredHiveId());
      setCachedAiScansCount(getLatestAiScans().length);
    };
    const onHiveEvent = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail;
      if (typeof detail === 'string') setSelectedHiveIdState(detail);
    };
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);

    window.addEventListener('storage', onStorage);
    window.addEventListener(HIVE_EVENT_NAME, onHiveEvent as EventListener);
    window.addEventListener('beeyield_data_updated', onStorage);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(HIVE_EVENT_NAME, onHiveEvent as EventListener);
      window.removeEventListener('beeyield_data_updated', onStorage);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Hydrate workspace preferences once from backend when signed in
  useEffect(() => {
    if (!userId || remoteHydratedRef.current) return;
    remoteHydratedRef.current = true;
    void dashboardCommandService.getWorkspacePrefs().then((prefs) => {
      if (!prefs) return;
      setWorkspaceSynced(true);
      if (prefs.active_apiary_id && !window.localStorage.getItem('beeyield_selected_apiary_id')) {
        setSelectedApiaryRaw(prefs.active_apiary_id);
      }
      if (prefs.active_hive_id && !readStoredHiveId()) {
        setSelectedHiveIdState(prefs.active_hive_id);
        window.localStorage.setItem(HIVE_STORAGE_KEY, prefs.active_hive_id);
      }
    });
  }, [userId, setSelectedApiaryRaw]);

  // Persist tab changes remotely (debounced)
  useEffect(() => {
    if (!userId || !activeTab) return;
    persistRemotePrefs({ last_active_tab: activeTab });
  }, [activeTab, userId, persistRemotePrefs]);

  const refreshSystemStatus = useCallback(async () => {
    const status = await dashboardCommandService.getSystemStatus();
    if (status) setSystemStatus(status);
    setCachedAiScansCount(getLatestAiScans().length);
  }, []);

  useEffect(() => {
    let idleId: number | null = null;
    let initTimer: number | null = null;
    if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
      idleId = window.requestIdleCallback(() => {
        void refreshSystemStatus();
      }, { timeout: 2000 });
    } else {
      initTimer = window.setTimeout(() => {
        void refreshSystemStatus();
      }, 300);
    }
    const timer = window.setInterval(() => {
      void refreshSystemStatus();
    }, 180000);
    return () => {
      if (idleId !== null && typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(idleId);
      }
      if (initTimer !== null) {
        window.clearTimeout(initTimer);
      }
      window.clearInterval(timer);
    };
  }, [refreshSystemStatus]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, []);

  const value = useMemo<BeeYieldWorkspaceContextValue>(
    () => ({
      apiaries,
      hives,
      devices,
      readings,
      selectedApiaryId: selectedApiary?.id || selectedApiaryId,
      selectedApiary,
      setSelectedApiaryId,
      selectedHiveId,
      selectedHive,
      setSelectedHiveId,
      apiaryHives,
      systemStatus,
      refreshSystemStatus,
      online,
      cachedAiScansCount,
      workspaceSynced,
    }),
    [
      apiaries,
      hives,
      devices,
      readings,
      selectedApiary,
      selectedApiaryId,
      setSelectedApiaryId,
      selectedHiveId,
      selectedHive,
      setSelectedHiveId,
      apiaryHives,
      systemStatus,
      refreshSystemStatus,
      online,
      cachedAiScansCount,
      workspaceSynced,
    ],
  );

  return (
    <BeeYieldWorkspaceContext.Provider value={value}>
      {children}
    </BeeYieldWorkspaceContext.Provider>
  );
};

export function useBeeYieldWorkspace(): BeeYieldWorkspaceContextValue | null {
  return useContext(BeeYieldWorkspaceContext);
}
