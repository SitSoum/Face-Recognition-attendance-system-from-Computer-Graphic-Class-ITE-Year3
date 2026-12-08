package config

import (
	"fmt"
	"net/url"
	"os"
	"strings"
)

type Settings struct {
	Address  string
	Worker   *url.URL
	Frontend string
}

// Load validates environment settings and returns the listener, worker URL and allowed frontend origin.
func Load() (Settings, error) {
	worker, err := httpOrigin(value("ATTENDANCE_WORKER_URL", "http://127.0.0.1:8001"))
	if err != nil {
		return Settings{}, fmt.Errorf("ATTENDANCE_WORKER_URL: %w", err)
	}
	frontend, err := httpOrigin(value("ATTENDANCE_FRONTEND_ORIGIN", "http://localhost:5173"))
	if err != nil {
		return Settings{}, fmt.Errorf("ATTENDANCE_FRONTEND_ORIGIN: %w", err)
	}
	return Settings{
		Address: value("ATTENDANCE_LISTEN_ADDR", "127.0.0.1:8000"),
		Worker:  worker, Frontend: frontend.String(),
	}, nil
}

// value reads one environment variable and returns the fallback when it is empty.
func value(key, fallback string) string {
	if result := strings.TrimSpace(os.Getenv(key)); result != "" {
		return result
	}
	return fallback
}

// httpOrigin accepts a single HTTP(S) origin and returns its URL without a trailing slash.
func httpOrigin(raw string) (*url.URL, error) {
	origin, err := url.Parse(raw)
	if err != nil || origin.Hostname() == "" || (origin.Scheme != "http" && origin.Scheme != "https") ||
		origin.User != nil || origin.RawQuery != "" || origin.ForceQuery || origin.Fragment != "" ||
		(origin.Path != "" && origin.Path != "/") {
		return nil, fmt.Errorf("expected an HTTP or HTTPS origin")
	}
	origin.Path = ""
	return origin, nil
}
