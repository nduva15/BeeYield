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

export interface OpticalQualityReport {
    sharpness_tenengrad: number | null;
    glare_pct: number | null;
    shadow_pct?: number | null;
    clipped_pct?: number | null;
    mean_luminance?: number | null;
    median_michelson_contrast?: number | null;
    partial_shade_spread?: number | null;
    harsh_partial_shade?: boolean | null;
    ood_bee_comb_prob?: number | null;
    ood_source?: string | null;
    tier?: 'optimal' | 'fair' | 'rejected' | string | null;
    cause_code?: string | null;
    alert_eligible?: boolean | null;
    coaching_en?: string | null;
    coaching_sw?: string | null;
    coaching?: { en: string; sw: string } | null;
    quality_score: number | null;
    gate_passed: boolean | null;
    gate_evaluated?: boolean;
    warnings?: string[];
}

export interface ScientificMetrics {
    optical_quality: OpticalQualityReport;
    sample_size_n?: number;
    sample_size_warning?: string | null;
    varroa_ile_pct: number;
    varroa_ci_95_pct: [number, number] | number[];
    mean_entropy_bits: number;
    normalized_entropy?: number;
    tta_disagreement_std?: number;
    top2_margin?: number;
    abstained?: boolean;
    abstention_reason?: string | null;
    coloss_tier: string;
    coloss_protocol: string;
    clinical_disclosure: string;
}

export interface AnalysisResults {
    bee_count: number;
    varroa_count?: number;
    varroa_rate_pct?: number;
    uncertainty_flagged?: boolean;
    health_status: 'Healthy' | 'Warning' | 'Critical' | 'Unknown' | string;
    health_score: number;
    confidence: number; // 0..1
    detections: BeeDetection[];
    disease_indicators: DiseaseIndicator[];
    recommendations: string[];
    optical_quality?: OpticalQualityReport | null;
    scientific_metrics?: ScientificMetrics | null;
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
    // PRD-09 scientific entrance biometrics
    fps?: number;
    duration_s?: number;
    px_per_mm?: number | null;
    in_count?: number;
    out_count?: number;
    net_flux?: number;
    in_rate_bpm?: number;
    out_rate_bpm?: number;
    pollen_foraging_ratio?: number | null;
    guard_fanning_tracks?: number;
    mean_tortuosity?: number;
    behavior_state?: string;
    optical_gate_status?: string;
    suppressed_metrics?: string[];
    gate_line?: { x1: number; y1: number; x2: number; y2: number; inward_side: string } | null;
    frame_summaries: EntranceTrackFrameSummary[];
}

export interface FusionEvaluateResponse {
    success: boolean;
    active_learning_item_id?: string | null;
    decision: {
        hive_id: string;
        timestamp_s: number;
        status: string;
        severity: string;
        fused_probability: number;
        active_modalities: string[];
        disagreement_score: number;
        corroborated: boolean;
        route_to_active_learning: boolean;
        recommended_action: string;
        evidence: Record<string, unknown>;
        clinical_disclosure?: string | null;
    };
    phenology: {
        weight: Record<string, unknown>;
        thermal: Record<string, unknown>;
    };
    persistence_state: Record<string, unknown>;
}

export interface ActiveLearningItem {
    item_id: string;
    hive_id: string;
    apiary_id?: string | null;
    source: string;
    predicted_label: string;
    fused_probability: number;
    disagreement_score: number;
    evidence: Record<string, unknown>;
    ceba_finding?: string | null;
    verification_status: 'pending' | 'farmer_verified' | string;
    verified_label?: string | null;
    is_true_positive?: boolean | null;
    alcohol_wash_mites_per_100?: number | null;
    farmer_notes?: string | null;
    created_at: number;
    verified_at?: number | null;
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

async function getMultipartAuthHeaders(): Promise<Record<string, string>> {
    const headers = await getAuthHeaders();
    const { 'Content-Type': _ct, ...rest } = headers as Record<string, string>;
    return rest;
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
            const headers = await getAuthHeaders();
            const response = await fetch(`${baseUrl}/image/models/status`, { headers });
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
        const headers = await getMultipartAuthHeaders();
        const formData = new FormData();
        formData.append('image', file, options?.filename || 'bee_crop.jpg');
        if (options?.enable_tta !== undefined) {
            formData.append('enable_tta', String(options.enable_tta));
        }
        const response = await fetch(`${baseUrl}/image/classify-crop`, {
            method: 'POST',
            headers,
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
        const headers = await getMultipartAuthHeaders();
        const formData = new FormData();
        formData.append('image', file, options?.filename || 'bee_crop.jpg');
        if (options?.enable_tta !== undefined) {
            formData.append('enable_tta', String(options.enable_tta));
        }
        const response = await fetch(`${baseUrl}/image/explain-crop`, {
            method: 'POST',
            headers,
            body: formData,
        });
        if (!response.ok) {
            const err = await response.json().catch(() => ({}));
            throw new Error((err as any).detail || 'Grad-CAM explanation failed');
        }
        return await response.json();
    },

    // PRD-09 BeeTrack v2.0 entrance burst tracking (ByteTrack + Kalman + Virtual Entrance Gate)
    async trackEntranceSequence(
        frames: Blob[],
        options?: {
            confidence?: number;
            overlap?: number;
            enable_tta?: boolean;
            fps?: number;
            gate_x1?: number;
            gate_y1?: number;
            gate_x2?: number;
            gate_y2?: number;
            inward_side?: 'top' | 'bottom' | 'left' | 'right';
            explicit_px_per_mm?: number;
        }
    ): Promise<EntranceTrackResponse> {
        const baseUrl = await resolveVisionBaseUrl();
        const headers = await getMultipartAuthHeaders();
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
        if (options?.fps !== undefined) {
            formData.append('fps', String(options.fps));
        }
        if (options?.gate_x1 !== undefined) formData.append('gate_x1', String(options.gate_x1));
        if (options?.gate_y1 !== undefined) formData.append('gate_y1', String(options.gate_y1));
        if (options?.gate_x2 !== undefined) formData.append('gate_x2', String(options.gate_x2));
        if (options?.gate_y2 !== undefined) formData.append('gate_y2', String(options.gate_y2));
        if (options?.inward_side) formData.append('inward_side', options.inward_side);
        if (options?.explicit_px_per_mm !== undefined) {
            formData.append('explicit_px_per_mm', String(options.explicit_px_per_mm));
        }
        const response = await fetch(`${baseUrl}/image/track-sequence`, {
            method: 'POST',
            headers,
            body: formData,
        });
        if (!response.ok) {
            const err = await response.json().catch(() => ({}));
            throw new Error((err as any).detail || 'Entrance sequence tracking failed');
        }
        return await response.json();
    },

    // PRD-09 Direct Video Burst Decoder (/api/v1/video/track-entrance)
    async trackEntranceVideo(
        videoFile: File,
        options?: {
            confidence?: number;
            overlap?: number;
            target_fps?: number;
            start_sec?: number;
            burst_seconds?: number;
            gate_x1?: number;
            gate_y1?: number;
            gate_x2?: number;
            gate_y2?: number;
            inward_side?: 'top' | 'bottom' | 'left' | 'right';
            explicit_px_per_mm?: number;
        }
    ): Promise<EntranceTrackResponse> {
        const baseUrl = await resolveVisionBaseUrl();
        const headers = await getMultipartAuthHeaders();
        const formData = new FormData();
        formData.append('video', videoFile, videoFile.name || 'entrance.mp4');
        if (options?.confidence !== undefined) formData.append('confidence_threshold', String(options.confidence));
        if (options?.overlap !== undefined) formData.append('overlap_threshold', String(options.overlap));
        if (options?.target_fps !== undefined) formData.append('target_fps', String(options.target_fps));
        if (options?.start_sec !== undefined) formData.append('start_sec', String(options.start_sec));
        if (options?.burst_seconds !== undefined) formData.append('burst_seconds', String(options.burst_seconds));
        if (options?.gate_x1 !== undefined) formData.append('gate_x1', String(options.gate_x1));
        if (options?.gate_y1 !== undefined) formData.append('gate_y1', String(options.gate_y1));
        if (options?.gate_x2 !== undefined) formData.append('gate_x2', String(options.gate_x2));
        if (options?.gate_y2 !== undefined) formData.append('gate_y2', String(options.gate_y2));
        if (options?.inward_side) formData.append('inward_side', options.inward_side);
        if (options?.explicit_px_per_mm !== undefined) {
            formData.append('explicit_px_per_mm', String(options.explicit_px_per_mm));
        }
        const response = await fetch(`${baseUrl}/video/track-entrance`, {
            method: 'POST',
            headers,
            body: formData,
        });
        if (!response.ok) {
            const err = await response.json().catch(() => ({}));
            throw new Error((err as any).detail || 'Direct entrance video tracking failed');
        }
        return await response.json();
    },

    // Fetch BeeHealthAI v2.0 provenance, deployed ONNX checkpoint status, and 6-class taxonomy
    async getBeeHealthModelStatus(): Promise<BeeHealthModelStatus | null> {
        try {
            const { API_V1_URL } = await import('./api');
            const headers = await getAuthHeaders();
            const response = await fetch(`${API_V1_URL}/image/model-status`, {
                method: 'GET',
                headers,
            });
            if (!response.ok) return null;
            return await response.json();
        } catch {
            return null;
        }
    },

    // PRD-05 Multimodal Bayesian Fusion evaluation
    async evaluateFusion(payload: Record<string, unknown>): Promise<FusionEvaluateResponse> {
        const baseUrl = await resolveVisionBaseUrl();
        const authHeaders = await getAuthHeaders();
        const response = await fetch(`${baseUrl}/fusion/evaluate`, {
            method: 'POST',
            headers: { ...authHeaders, 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        });
        if (!response.ok) {
            const err = await response.json().catch(() => ({}));
            throw new Error((err as any).detail || 'Multimodal fusion evaluation failed');
        }
        return await response.json();
    },

    // PRD-07 Unified FrameSense -> BeeVision -> PRD-05 Fusion Bridge
    async runFrameSenseBeeVisionBridge(
        file: Blob,
        options: {
            hiveId: string;
            apiaryId?: string;
            broodSolidityPct?: number;
            filename?: string;
        }
    ): Promise<{ vision: ImageAnalysisResponse; fusion: FusionEvaluateResponse }> {
        const formData = new FormData();
        formData.append('image', file, options.filename || 'comb_frame.jpg');
        formData.append('enable_tta', 'true');
        if (options.hiveId) formData.append('hive_id', options.hiveId);
        if (options.apiaryId) formData.append('apiary_id', options.apiaryId);

        const vision = await this.analyzeImage(formData, { analysis_type: 'full' });

        const indicators = vision.results.disease_indicators || [];
        const probFor = (needle: string) =>
            indicators
                .filter((i) => i.disease.toLowerCase().includes(needle))
                .reduce((max, i) => Math.max(max, i.probability), 0);

        const opticalQualityScore = vision.results.optical_quality?.quality_score;
        const resolvedQualityScore =
            typeof opticalQualityScore === 'number' && Number.isFinite(opticalQualityScore)
                ? Math.min(1, Math.max(0, opticalQualityScore))
                : Math.min(1, Math.max(0.5, vision.results.confidence || 0.75));

        const fusion = await this.evaluateFusion({
            hive_id: options.hiveId || 'default-hive',
            vision: {
                available: true,
                quality_score: resolvedQualityScore,
                varroa_prob: probFor('varroa'),
                dwv_prob: probFor('deformed') || probFor('dwv'),
                shb_prob: probFor('beetle') || probFor('shb'),
                ant_intrusion_prob: probFor('ant'),
                predator_wasp_prob: probFor('wasp'),
                robbing_fighting_prob: probFor('robbing'),
                brood_solidity_pct: options.broodSolidityPct ?? null,
            },
        });
        return { vision, fusion };
    },

    // PRD-08 Active Learning Queue, 1-Tap Verification & Retraining/Distillation Export
    async listActiveLearningQueue(params?: {
        hive_id?: string;
        status?: string;
        limit?: number;
    }): Promise<{ total: number; items: ActiveLearningItem[] }> {
        const baseUrl = await resolveVisionBaseUrl();
        const headers = await getAuthHeaders();
        const qs = new URLSearchParams();
        if (params?.hive_id) qs.set('hive_id', params.hive_id);
        if (params?.status) qs.set('status', params.status);
        if (params?.limit) qs.set('limit', String(params.limit));
        const suffix = qs.toString() ? `?${qs.toString()}` : '';
        const response = await fetch(`${baseUrl}/active-learning/queue${suffix}`, { headers });
        if (!response.ok) return { total: 0, items: [] };
        return await response.json();
    },

    async verifyActiveLearningItem(payload: {
        item_id: string;
        verified_label: string;
        is_true_positive: boolean;
        verified_by?: string;
        alcohol_wash_mites_per_100?: number;
        ceba_finding?: string;
        farmer_notes?: string;
    }): Promise<{ success: boolean; item: ActiveLearningItem }> {
        const baseUrl = await resolveVisionBaseUrl();
        const authHeaders = await getAuthHeaders();
        const response = await fetch(`${baseUrl}/active-learning/verify`, {
            method: 'POST',
            headers: { ...authHeaders, 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        });
        if (!response.ok) {
            const err = await response.json().catch(() => ({}));
            throw new Error((err as any).detail || 'Verification failed');
        }
        return await response.json();
    },

    async exportVerifiedActiveLearning(): Promise<{
        success: boolean;
        verified_count: number;
        distillation_appended: number;
    }> {
        const baseUrl = await resolveVisionBaseUrl();
        const headers = await getAuthHeaders();
        const response = await fetch(`${baseUrl}/active-learning/export`, { method: 'POST', headers });
        if (!response.ok) {
            const err = await response.json().catch(() => ({}));
            throw new Error((err as any).detail || 'Export failed');
        }
        return await response.json();
    },

    // PRD-04 Edge Sound Analysis v5.0 (PCEN + Dual-STFT + Circadian EWMA)
    async analyzeHiveSoundV5(
        audioBlob: Blob,
        options?: {
            hiveId?: string;
            localHour?: number;
            ambientTempC?: number;
            isDaytime?: boolean;
            filename?: string;
        }
    ): Promise<Record<string, any>> {
        const baseUrl = await resolveVisionBaseUrl();
        const headers = await getMultipartAuthHeaders();
        const formData = new FormData();
        formData.append('audio', audioBlob, options?.filename || 'hive_recording.wav');
        if (options?.hiveId) formData.append('hive_id', options.hiveId);
        if (options?.localHour !== undefined) formData.append('local_hour', String(options.localHour));
        if (options?.ambientTempC !== undefined) formData.append('ambient_temp_c', String(options.ambientTempC));
        if (options?.isDaytime !== undefined) formData.append('is_daytime', String(options.isDaytime));

        const response = await fetch(`${baseUrl}/sound/analyze`, {
            method: 'POST',
            headers,
            body: formData,
        });
        if (!response.ok) {
            const err = await response.json().catch(() => ({}));
            throw new Error((err as any).detail || 'Edge Sound v5.0 analysis failed');
        }
        return await response.json();
    }
};
