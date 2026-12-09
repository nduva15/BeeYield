import { apiDelete, apiGet, getAuthHeaders } from './api';

export interface BoundingBox {
    x: number;
    y: number;
    width: number;
    height: number;
}

export interface BeeDetection {
    id: number;
    label: string;
    confidence: number; // 0..1
    health?: string;
    health_confidence?: number; // 0..1
    bbox: BoundingBox;
}

export interface DiseaseIndicator {
    disease: string;
    probability: number; // 0..1
    affected_bees: number[];
    severity: 'Low' | 'Medium' | 'High' | 'Critical' | string;
}

export interface AnalysisResults {
    bee_count: number;
    health_status: 'Healthy' | 'Warning' | 'Critical' | 'Unknown' | string;
    health_score: number;
    confidence: number; // 0..1
    detections: BeeDetection[];
    disease_indicators: DiseaseIndicator[];
    recommendations: string[];
    predicted_health_class?: string | null;
    predicted_health_display_name?: string | null;
    health_probabilities?: Record<string, number> | null;
    model_version?: string | null;
    limitations_disclosure?: string | null;
}

export interface BeeHealthTaxonomyItem {
    key: string;
    display_name: string;
    field_action: string;
}

export interface BeeHealthModelStatus {
    system: string;
    package_version: string;
    dataset_foundation: string;
    onnx_deployed: boolean;
    onnx_filename?: string | null;
    backbone?: string | null;
    tta_views: number;
    ml_api_configured: boolean;
    verified_cv_metrics?: Record<string, number | string> | null;
    prd_targets: {
        weighted_f1: number;
        accuracy: number;
        min_class_f1: number;
        yolo_varroa_map50: number;
        gpu_latency_ms: number;
        cpu_latency_ms: number;
    };
    taxonomy: BeeHealthTaxonomyItem[];
    limitations_disclosure: string;
}

export interface ImageAnalysisResponse {
    success: boolean;
    analysis_id: string;
    status: 'processing' | 'completed' | 'failed' | string;
    results: AnalysisResults;
    image_url?: string | null;
    annotated_image_url?: string | null;
    created_at: string;
    processing_time_ms: number;
}

export interface AnalysisHistoryItem {
    id: string;
    thumbnail_url?: string | null;
    bee_count: number;
    health_score: number;
    health_status: string;
    created_at?: string | null;
    hive_id?: string | null;
    apiary_id?: string | null;
}

export interface AnalysisHistoryResponse {
    total: number;
    items: AnalysisHistoryItem[];
}

export interface HealthTrendPoint {
    date?: string | null;
    health_score: number;
    bee_count: number;
    health_status?: string | null;
}

export interface HealthTrendsResponse {
    hive_id: string;
    trends: HealthTrendPoint[];
    average_score?: number | null;
    total_analyses?: number;
}

export interface VisionModelStatus {
    status: string;
    model_version: string;
    device: string;
    detector_mode: string;
    detector_weights_found: boolean;
    classifier_mode: string;
    classifier_weights_found: boolean;
    tta_enabled: boolean;
    classifier_classes: string[];
}

export interface CropClassificationResponse {
    predicted_class: string;
    display_label: string;
    confidence: number;
    probabilities: Record<string, number>;
    tta_enabled: boolean;
    classifier_mode: string;
    processing_time_ms: number;
}

export interface CropExplanationResponse extends CropClassificationResponse {
    heatmap_data_url: string;
    explanation_method: string;
}

export interface EntranceTrackFrameSummary {
    frame_index: number;
    bee_count: number;
    health_score: number;
    health_status: string;
    detections: BeeDetection[];
}

export interface EntranceTrackResponse {
    success: boolean;
    frames_processed: number;
    unique_tracks: number;
    pollen_carriers: number;
    varroa_alerts: number;
    dwv_alerts: number;
    wasp_invaders: number;
    ant_or_shb_alerts: number;
    average_health_score: number;
    processing_time_ms: number;
    detector_mode: string;
    classifier_mode: string;
    frame_summaries: EntranceTrackFrameSummary[];
}

async function resolveVisionBaseUrl(): Promise<string> {
    const mlOverride = (import.meta as any).env?.VITE_ML_API_URL as string | undefined;
    if (mlOverride && mlOverride.trim().length > 0) {
        const clean = mlOverride.replace(/\/+$/, '');
        return clean.endsWith('/api/v1') ? clean : `${clean}/api/v1`;
    }
    const { API_V1_URL } = await import('./api');
    return API_V1_URL;
}

export const imageAnalysisService = {
    // Analyze Bee Image
    async analyzeImage(
        formData: FormData,
        params?: {
            confidence?: number;
            overlap?: number;
            analysis_type?: string;
        }
    ): Promise<ImageAnalysisResponse> {
        const headers = await getAuthHeaders();
        // Remove Content-Type header to let browser set it with boundary for FormData
        const { 'Content-Type': ct, ...restHeaders } = headers as any;

        // Append params to FormData if provided
        if (params) {
            if (params.confidence) formData.append('confidence_threshold', params.confidence.toString());
            if (params.overlap) formData.append('overlap_threshold', params.overlap.toString());
            if (params.analysis_type) formData.append('analysis_type', params.analysis_type);
        }

        try {
            // Dynamic import to avoid circular dependencies if any, and ensure we get the latest URL
            const { API_V1_URL } = await import('./api');
            const response = await fetch(`${API_V1_URL}/image/analyze`, {
                method: 'POST',
                headers: {
                    ...restHeaders,
                },
                body: formData
            });

            if (!response.ok) {
                const error = await response.json().catch(() => ({}));
                throw new Error((error as any).detail || 'Analysis failed');
            }

            return await response.json();
        } catch (error) {
            console.error('Error analyzing image:', error);
            throw error;
        }
    },

    // Get specific analysis
    async getAnalysis(id: string): Promise<ImageAnalysisResponse> {
        try {
            const headers = await getAuthHeaders();
            return await apiGet<ImageAnalysisResponse>(`/image/analysis/${id}`, {}, { headers });
        } catch (error) {
            console.error('Error fetching analysis:', error);
            throw error;
        }
    },

    // List user analyses
    async listAnalyses(params: {
        hive_id?: string;
        apiary_id?: string;
        limit?: number;
        offset?: number;
    }): Promise<AnalysisHistoryResponse> {
        try {
            const headers = await getAuthHeaders();
            return await apiGet<AnalysisHistoryResponse>('/image/analyses', params, { headers });
        } catch (error) {
            console.error('Error listing analyses:', error);
            // Return empty structure on error to prevent UI crashes
            return { items: [], total: 0 };
        }
    },

    // Delete analysis
    async deleteAnalysis(id: string): Promise<{ success: boolean }> {
        try {
            const headers = await getAuthHeaders();
            return await apiDelete<{ success: boolean }>(`/image/analysis/${id}`, { headers });
        } catch (error) {
            console.error('Error deleting analysis:', error);
            throw error;
        }
    },

    // Get hive health trends
    async getHealthTrends(hiveId: string, days = 30): Promise<HealthTrendsResponse | null> {
        try {
            const headers = await getAuthHeaders();
            return await apiGet<HealthTrendsResponse>(`/image/health-trends/${hiveId}`, { days }, { headers });
        } catch (error) {
            console.error('Error fetching health trends:', error);
            return null;
        }
    },

    // Check ML Vision service model & TTA readiness
    async getModelStatus(): Promise<VisionModelStatus | null> {
        try {
            const baseUrl = await resolveVisionBaseUrl();
            const response = await fetch(`${baseUrl}/image/models/status`);
            if (!response.ok) return null;
            return await response.json();
        } catch {
            return null;
        }
    },

    // Direct single-bee crop classification (BeeImage classes + TTA)
    async classifyCrop(
        file: Blob,
        options?: { enable_tta?: boolean; filename?: string }
    ): Promise<CropClassificationResponse> {
        const baseUrl = await resolveVisionBaseUrl();
        const formData = new FormData();
        formData.append('image', file, options?.filename || 'bee_crop.jpg');
        if (options?.enable_tta !== undefined) {
            formData.append('enable_tta', String(options.enable_tta));
        }
        const response = await fetch(`${baseUrl}/image/classify-crop`, {
            method: 'POST',
            body: formData,
        });
        if (!response.ok) {
            const err = await response.json().catch(() => ({}));
            throw new Error((err as any).detail || 'Crop classification failed');
        }
        return await response.json();
    },

    // Single-bee classification with Grad-CAM visual explanation heatmap
    async explainCrop(
        file: Blob,
        options?: { enable_tta?: boolean; filename?: string }
    ): Promise<CropExplanationResponse> {
        const baseUrl = await resolveVisionBaseUrl();
        const formData = new FormData();
        formData.append('image', file, options?.filename || 'bee_crop.jpg');
        if (options?.enable_tta !== undefined) {
            formData.append('enable_tta', String(options.enable_tta));
        }
        const response = await fetch(`${baseUrl}/image/explain-crop`, {
            method: 'POST',
            body: formData,
        });
        if (!response.ok) {
            const err = await response.json().catch(() => ({}));
            throw new Error((err as any).detail || 'Grad-CAM explanation failed');
        }
        return await response.json();
    },

    // BeeAlarmed-style entrance frame sequence tracking (Kalman/IoU tracker)
    async trackEntranceSequence(
        frames: Blob[],
        options?: { confidence?: number; overlap?: number; enable_tta?: boolean }
    ): Promise<EntranceTrackResponse> {
        const baseUrl = await resolveVisionBaseUrl();
        const formData = new FormData();
        frames.forEach((blob, idx) => {
            formData.append('frames', blob, `frame_${idx}.jpg`);
        });
        if (options?.confidence !== undefined) {
            formData.append('confidence_threshold', String(options.confidence));
        }
        if (options?.overlap !== undefined) {
            formData.append('overlap_threshold', String(options.overlap));
        }
        if (options?.enable_tta !== undefined) {
            formData.append('enable_tta', String(options.enable_tta));
        }
        const response = await fetch(`${baseUrl}/image/track-sequence`, {
            method: 'POST',
            body: formData,
        });
        if (!response.ok) {
            const err = await response.json().catch(() => ({}));
            throw new Error((err as any).detail || 'Entrance sequence tracking failed');
        }
        return await response.json();
    },

    // Fetch BeeHealthAI v2.0 provenance, deployed ONNX checkpoint status, and 6-class taxonomy
    async getBeeHealthModelStatus(): Promise<BeeHealthModelStatus | null> {
        try {
            const { API_V1_URL } = await import('./api');
            const response = await fetch(`${API_V1_URL}/image/model-status`, {
                method: 'GET',
            });
            if (!response.ok) return null;
            return await response.json();
        } catch {
            return null;
        }
    }
};
