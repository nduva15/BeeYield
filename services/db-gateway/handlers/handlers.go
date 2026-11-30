// Package handlers provides HTTP handlers for the database gateway.
// Supabase operations are proxied to the Rust service.
// ClickHouse operations are handled directly in Go.
// ZERO hardcoded data — everything comes from requests or environment.
package handlers

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"time"


	"beeyield/db-gateway/config"
)

// Gateway holds shared state for all handlers.
type Gateway struct {
	Config     *config.Config
	HTTPClient *http.Client
}

// NewGateway creates a new Gateway with all clients.
func NewGateway(cfg *config.Config) *Gateway {
	return &Gateway{
		Config:     cfg,
		HTTPClient: &http.Client{
			Timeout: 15 * time.Second,
		},
	}
}

// ========== SUPABASE PROXY HANDLERS ==========
// These forward requests to the Rust Supabase service.

// ProxyInsert proxies POST /db/insert to Rust service.
func (g *Gateway) ProxyInsert(w http.ResponseWriter, r *http.Request) {
	g.proxyToRust(w, r, "/db/insert", http.MethodPost)
}

// ProxySelect proxies POST /db/select to Rust service.
func (g *Gateway) ProxySelect(w http.ResponseWriter, r *http.Request) {
	g.proxyToRust(w, r, "/db/select", http.MethodPost)
}

// ProxyUpdate proxies PATCH /db/update to Rust service.
func (g *Gateway) ProxyUpdate(w http.ResponseWriter, r *http.Request) {
	g.proxyToRust(w, r, "/db/update", http.MethodPatch)
}

// ProxyDelete proxies DELETE /db/delete to Rust service.
func (g *Gateway) ProxyDelete(w http.ResponseWriter, r *http.Request) {
	g.proxyToRust(w, r, "/db/delete", http.MethodDelete)
}

// ProxyUpsert proxies POST /db/upsert to Rust service.
func (g *Gateway) ProxyUpsert(w http.ResponseWriter, r *http.Request) {
	g.proxyToRust(w, r, "/db/upsert", http.MethodPost)
}

// ProxyGetByID proxies POST /db/get-by-id to Rust service.
func (g *Gateway) ProxyGetByID(w http.ResponseWriter, r *http.Request) {
	g.proxyToRust(w, r, "/db/get-by-id", http.MethodPost)
}

// ProxyAIRoute proxies POST /ai/route to Rust service.
func (g *Gateway) ProxyAIRoute(w http.ResponseWriter, r *http.Request) {
	g.proxyToRust(w, r, "/ai/route", http.MethodPost)
}

// ProxyAITokenize proxies POST /ai/tokenize to Rust service.
func (g *Gateway) ProxyAITokenize(w http.ResponseWriter, r *http.Request) {
	g.proxyToRust(w, r, "/ai/tokenize", http.MethodPost)
}



// proxyToRust forwards a request to the Rust DB service.
func (g *Gateway) proxyToRust(w http.ResponseWriter, r *http.Request, path string, method string) {
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 10<<20))
	if err != nil {
		http.Error(w, `{"success":false,"error":"failed to read request body"}`, http.StatusBadRequest)
		return
	}
	defer r.Body.Close()

	url := fmt.Sprintf("%s%s", g.Config.RustDBURL(), path)
	req, err := http.NewRequestWithContext(r.Context(), method, url, bytes.NewReader(body))
	if err != nil {
		http.Error(w, `{"success":false,"error":"failed to create proxy request"}`, http.StatusInternalServerError)
		return
	}
	req.Header.Set("Content-Type", "application/json")

	resp, err := g.HTTPClient.Do(req)
	if err != nil {
		log.Printf("[Gateway] Rust proxy error: %v", err)
		http.Error(w, `{"success":false,"error":"rust service unavailable"}`, http.StatusBadGateway)
		return
	}
	defer resp.Body.Close()

	respBody, _ := io.ReadAll(resp.Body)

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(resp.StatusCode)
	w.Write(respBody)
}



// ========== HEALTH CHECK ==========

// HealthCheck returns the status of all connected services.
func (g *Gateway) HealthCheck(w http.ResponseWriter, r *http.Request) {
	rustStatus := "unknown"

	// Check Rust service
	resp, err := g.HTTPClient.Get(fmt.Sprintf("%s/health", g.Config.RustDBURL()))
	if err != nil {
		rustStatus = "unavailable"
	} else {
		defer resp.Body.Close()
		if resp.StatusCode == http.StatusOK {
			rustStatus = "connected"
		} else {
			rustStatus = "error"
		}
	}

	result := map[string]interface{}{
		"service":    "beeyield-db-gateway",
		"status":     "ok",
		"rust_db":    rustStatus,
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(result)
}

// ========== KAGGLE INFERENCE HANDLERS ==========

// TriggerKaggleInference starts a remote job on Kaggle.
func (g *Gateway) TriggerKaggleInference(w http.ResponseWriter, r *http.Request) {
	var data struct {
		AudioURL  string `json:"audio_url"`
		HiveID    string `json:"hive_id"`
		ModelType string `json:"model_type"`
	}

	if err := json.NewDecoder(r.Body).Decode(&data); err != nil {
		http.Error(w, `{"success":false,"error":"invalid JSON"}`, http.StatusBadRequest)
		return
	}

	log.Printf("[Kaggle] Remote inference requested for Hive: %q, Audio: %q (not implemented)", data.HiveID, data.AudioURL)

	// No Kaggle API integration exists yet. Fail loudly instead of returning a
	// fabricated job so callers never mistake a stub for a real inference.
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusNotImplemented)
	json.NewEncoder(w).Encode(map[string]interface{}{
		"success": false,
		"error":   "remote Kaggle inference is not implemented",
	})
}

// GetKaggleInferenceStatus returns the status of a Kaggle job.
func (g *Gateway) GetKaggleInferenceStatus(w http.ResponseWriter, r *http.Request) {
	log.Printf("[Kaggle] Status requested for Job: %q (not implemented)", r.URL.Path[len("/inference/kaggle/status/"):])

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusNotImplemented)
	json.NewEncoder(w).Encode(map[string]interface{}{
		"success": false,
		"error":   "remote Kaggle inference is not implemented",
	})
}
