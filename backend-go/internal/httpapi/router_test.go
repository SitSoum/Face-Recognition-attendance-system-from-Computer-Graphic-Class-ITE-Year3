package httpapi

import (
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

	"attendance/backend/internal/config"
)

// TestGateway checks the health, CORS, export headers and streaming API contract against a local worker.
func TestGateway(t *testing.T) {
	worker := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/health":
			w.WriteHeader(200)
		case "/attendance/export":
			if r.URL.Query().Get("subject_id") != "7" {
				t.Error("export query parameter did not reach the worker")
			}
			w.Header().Set("Access-Control-Allow-Origin", "*")
			w.Header().Set("Content-Disposition", "attachment; filename=attendance.xlsx")
			w.Write([]byte("xlsx-fixture"))
		case "/video_feed_webcam/7":
			w.Header().Set("Content-Type", "multipart/x-mixed-replace; boundary=frame")
			w.Write([]byte("--frame\r\n"))
			w.(http.Flusher).Flush()
		default:
			http.NotFound(w, r)
		}
	}))
	target, err := url.Parse(worker.URL)
	if err != nil {
		t.Fatal(err)
	}
	frontend := "http://localhost:5173"
	entry := httptest.NewServer(New(config.Settings{Worker: target, Frontend: frontend}))
	defer entry.Close()

	for _, tc := range []struct {
		method, path, body string
		status             int
	}{
		{"GET", "/health", "go", 200},
		{"GET", "/ready", "ready", 200},
		{"GET", "/attendance/export?subject_id=7", "xlsx-fixture", 200},
		{"GET", "/video_feed_webcam/7", "--frame", 200},
		{"OPTIONS", "/subjects", "", 204},
	} {
		req, err := http.NewRequest(tc.method, entry.URL+tc.path, nil)
		if err != nil {
			t.Fatal(err)
		}
		req.Header.Set("Origin", frontend)
		resp, err := entry.Client().Do(req)
		if err != nil {
			t.Fatal(err)
		}
		body, err := io.ReadAll(resp.Body)
		resp.Body.Close()
		if err != nil || resp.StatusCode != tc.status || !strings.Contains(string(body), tc.body) {
			t.Fatalf("%s %s: status=%d body=%s err=%v", tc.method, tc.path, resp.StatusCode, body, err)
		}
		if got := resp.Header.Get("Access-Control-Allow-Origin"); got != frontend {
			t.Fatalf("unexpected origin %q", got)
		}
		if strings.HasPrefix(tc.path, "/attendance/export") && resp.Header.Get("Content-Disposition") == "" {
			t.Fatal("export lost its attachment header")
		}
		if strings.HasPrefix(tc.path, "/video_feed_webcam") && !strings.HasPrefix(resp.Header.Get("Content-Type"), "multipart/") {
			t.Fatal("stream lost its multipart content type")
		}
	}

	worker.Close()
	resp, err := entry.Client().Get(entry.URL + "/ready")
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if resp.StatusCode != http.StatusServiceUnavailable {
		t.Fatalf("ready status with worker offline = %d", resp.StatusCode)
	}
}
