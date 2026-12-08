package main

import (
	"log"
	"net/http"
	"time"

	"attendance/backend/internal/config"
	"attendance/backend/internal/httpapi"
)

// main loads the local configuration and runs the Go attendance HTTP server.
func main() {
	settings, err := config.Load()
	if err != nil {
		log.Fatal(err)
	}
	server := &http.Server{
		Addr:              settings.Address,
		Handler:           httpapi.New(settings),
		ReadHeaderTimeout: 5 * time.Second,
		IdleTimeout:       60 * time.Second,
	}
	log.Printf("Attendance API listening on http://%s", server.Addr)
	log.Fatal(server.ListenAndServe())
}
