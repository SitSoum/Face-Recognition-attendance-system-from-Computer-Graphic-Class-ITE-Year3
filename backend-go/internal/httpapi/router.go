package httpapi

import (
	"encoding/json"
	"log"
	"net/http"
	"net/http/httputil"
	"time"

	"attendance/backend/internal/config"
)

type API struct {
	settings config.Settings
	client   *http.Client
}

// New registers the Go health endpoints and routes attendance API requests to the Python service.
func New(settings config.Settings) http.Handler {
	api := &API{settings: settings, client: &http.Client{Timeout: 2 * time.Second}}
	proxy := &httputil.ReverseProxy{
		Rewrite:        api.rewrite,
		ModifyResponse: stripWorkerCORS,
		ErrorHandler:   failWorkerRequest,
		FlushInterval:  -1,
	}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", api.health)
	mux.HandleFunc("GET /ready", api.ready)
	for _, resource := range []string{
		"/subjects", "/students", "/student-subject", "/student-images", "/attendance", "/recognize",
	} {
		mux.Handle(resource, proxy)
		mux.Handle(resource+"/", proxy)
	}
	mux.Handle("/video_feed_webcam/", proxy)
	mux.Handle("/video_feed_ip/", proxy)
	return api.withCORS(mux)
}

// rewrite sends the original API path, query and request body to the configured worker.
func (api *API) rewrite(req *httputil.ProxyRequest) {
	req.SetURL(api.settings.Worker)
	req.SetXForwarded()
}

// stripWorkerCORS makes the Go entry point the source of cross-origin response headers.
func stripWorkerCORS(response *http.Response) error {
	for _, name := range []string{"Allow-Origin", "Allow-Headers", "Allow-Methods", "Allow-Credentials", "Expose-Headers"} {
		response.Header.Del("Access-Control-" + name)
	}
	return nil
}

// failWorkerRequest logs a proxy failure and returns a JSON error to the API client.
func failWorkerRequest(w http.ResponseWriter, r *http.Request, err error) {
	log.Printf("worker request failed for %s: %v", r.URL.Path, err)
	jsonResponse(w, http.StatusBadGateway, map[string]string{"detail": "The Python attendance service is unavailable."})
}

// health reports whether the Go HTTP server itself can respond.
func (api *API) health(w http.ResponseWriter, _ *http.Request) {
	jsonResponse(w, http.StatusOK, map[string]string{"status": "ok", "backend": "go"})
}

// ready checks the worker's health endpoint and returns 503 until the worker responds.
func (api *API) ready(w http.ResponseWriter, r *http.Request) {
	request, err := http.NewRequestWithContext(r.Context(), http.MethodGet, api.settings.Worker.String()+"/health", nil)
	if err == nil {
		var response *http.Response
		response, err = api.client.Do(request)
		if err == nil {
			response.Body.Close()
			if response.StatusCode == http.StatusOK {
				jsonResponse(w, http.StatusOK, map[string]string{"status": "ready"})
				return
			}
		}
	}
	jsonResponse(w, http.StatusServiceUnavailable, map[string]string{"detail": "The Python attendance service is unavailable."})
}

// withCORS wraps the API with preflight responses for the configured frontend origin.
func (api *API) withCORS(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Add("Vary", "Origin")
		if r.Header.Get("Origin") == api.settings.Frontend {
			w.Header().Set("Access-Control-Allow-Origin", api.settings.Frontend)
			w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
			w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization")
			w.Header().Set("Access-Control-Expose-Headers", "Content-Disposition")
			if r.Method == http.MethodOptions {
				w.WriteHeader(http.StatusNoContent)
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}

// jsonResponse writes the supplied status and string fields as a JSON response.
func jsonResponse(w http.ResponseWriter, status int, value map[string]string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(value); err != nil {
		log.Printf("write JSON response: %v", err)
	}
}
