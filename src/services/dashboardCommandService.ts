import { API_V1_URL, getAuthHeaders } from './api';

export interface DashboardVisionStatus {
  system: string;
  version: string;
  onnx_deployed: boolean;
  onnx_filename?: string | null;
  backbone?: string | null;
  tta_views: number;
  class_count: number;
  verified_cv_metrics?: Record<string, number | string> | null;
  limitations_disclosure?: string | null;
}

export interface DashboardAcousticStatus {
  engine: string;
  version: string;
  checkpoint_loaded: boolean;
  loho_benchmark?: Record<string, any> | null;
  bee_gate_benchmark?: Record<string, any> | null;
}

export interface DashboardInfrastructureStatus {
  supabase_configured: boolean;
  cnpg_rw_configured: boolean;
  cnpg_ro_configured: boolean;
  ml_vision_api_configured: boolean;
  ceba_gemini_configured: boolean;
}

export interface DashboardSystemStatus {
  status: string;
  checked_at: string;
  vision: DashboardVisionStatus;
  acoustic: DashboardAcousticStatus;
  infrastructure: DashboardInfrastructureStatus;
}

export interface WorkspacePreferences {
  active_apiary_id: string;
  active_hive_id: string;
  last_active_tab: string;
  updated_at?: string | null;
  saved_remotely?: boolean;
}

export const dashboardCommandService = {
  async getSystemStatus(): Promise<DashboardSystemStatus | null> {
    try {
      const resp = await fetch(`${API_V1_URL}/dashboard/system-status`, {
        method: 'GET',
      });
      if (!resp.ok) return null;
      return (await resp.json()) as DashboardSystemStatus;
    } catch {
      return null;
    }
  },

  async getWorkspacePrefs(): Promise<WorkspacePreferences | null> {
    try {
      const headers = await getAuthHeaders();
      if (!headers.Authorization) return null;
      const resp = await fetch(`${API_V1_URL}/dashboard/workspace-prefs`, {
        method: 'GET',
        headers,
      });
      if (!resp.ok) return null;
      return (await resp.json()) as WorkspacePreferences;
    } catch {
      return null;
    }
  },

  async saveWorkspacePrefs(
    partial: Partial<Pick<WorkspacePreferences, 'active_apiary_id' | 'active_hive_id' | 'last_active_tab'>>,
  ): Promise<WorkspacePreferences | null> {
    try {
      const headers = await getAuthHeaders();
      if (!headers.Authorization) return null;
      const resp = await fetch(`${API_V1_URL}/dashboard/workspace-prefs`, {
        method: 'PUT',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(partial),
      });
      if (!resp.ok) return null;
      return (await resp.json()) as WorkspacePreferences;
    } catch {
      return null;
    }
  },
};
