package main

import (
	"context"
	"database/sql"
	"errors"
	"log"
	"net/http"
	"net/url"
	"os"
	"os/signal"
	"syscall"
	"time"

	"travelos/core/aitools"
	"travelos/core/catalog"
	"travelos/core/commerce"
	"travelos/core/identity"
	"travelos/core/trips"

	_ "github.com/jackc/pgx/v5/stdlib"
)

func main() {
	if err := run(); err != nil {
		log.Fatal(err)
	}
}

func run() error {
	if os.Getenv("PGHOST") == "" {
		return errors.New("PGHOST is required")
	}
	db, err := sql.Open("pgx", "")
	if err != nil {
		return errors.New("invalid database configuration")
	}
	defer db.Close()
	origin := os.Getenv("WEB_ORIGIN")
	if origin == "" {
		origin = "http://127.0.0.1:3000"
	}
	parsedOrigin, err := url.Parse(origin)
	if err != nil || (parsedOrigin.Scheme != "http" && parsedOrigin.Scheme != "https") ||
		parsedOrigin.Hostname() == "" || parsedOrigin.Scheme+"://"+parsedOrigin.Host != origin {
		return errors.New("WEB_ORIGIN must be an HTTP(S) origin without a path")
	}
	quoteTTL, err := commerceTTL("COMMERCE_QUOTE_TTL", 5*time.Minute)
	if err != nil {
		return err
	}
	holdTTL, err := commerceTTL("COMMERCE_HOLD_TTL", 10*time.Minute)
	if err != nil {
		return err
	}
	webhookSecret := os.Getenv("PAYMENT_WEBHOOK_SECRET")
	if webhookSecret != "" && len(webhookSecret) < 32 {
		return errors.New("PAYMENT_WEBHOOK_SECRET must contain at least 32 bytes")
	}
	router := http.NewServeMux()
	router.Handle("/health/", healthHandler(func(ctx context.Context) error { return checkSchema(ctx, db) }))
	identity.RegisterRoutes(router, db, origin)
	catalog.RegisterRoutes(router, db, origin)
	trips.RegisterRoutes(router, db, origin)
	checkout := commerce.RegisterRoutes(router, db, commerce.Config{
		Origin: origin, WebhookSecret: webhookSecret, QuoteTTL: quoteTTL, HoldTTL: holdTTL,
	})
	aitools.Register(router, db, origin)

	server := &http.Server{
		Addr:              ":8080",
		Handler:           router,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       5 * time.Second,
		WriteTimeout:      5 * time.Second,
		IdleTimeout:       30 * time.Second,
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	workerDone := make(chan struct{})
	go func() {
		defer close(workerDone)
		if temporalHost := os.Getenv("TEMPORAL_ADDRESS"); temporalHost != "" {
			if err := checkout.RunTemporal(ctx, temporalHost); err != nil {
				log.Print("commerce Temporal configuration invalid")
			}
			return
		}
		checkout.Run(ctx)
	}()
	defer func() {
		stop()
		<-workerDone
	}()

	serverError := make(chan error, 1)
	go func() {
		log.Print("API listening on :8080")
		serverError <- server.ListenAndServe()
	}()

	select {
	case err := <-serverError:
		return err
	case <-ctx.Done():
		shutdown, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		return server.Shutdown(shutdown)
	}
}

func commerceTTL(name string, defaultTTL time.Duration) (time.Duration, error) {
	value := os.Getenv(name)
	if value == "" {
		return defaultTTL, nil
	}
	ttl, err := time.ParseDuration(value)
	if err != nil || ttl < 2*time.Second || ttl > 30*time.Minute {
		return 0, errors.New(name + " must be a duration between 2s and 30m")
	}
	return ttl, nil
}

func checkSchema(ctx context.Context, db *sql.DB) error {
	var migrated bool
	err := db.QueryRowContext(ctx, "SELECT count(*) = 18 FROM public.schema_migrations WHERE version BETWEEN 1 AND 18").Scan(&migrated)
	if err != nil {
		return err
	}
	if !migrated {
		return errors.New("required migrations are missing")
	}
	return nil
}

func healthHandler(check func(context.Context) error) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /health/live", func(w http.ResponseWriter, r *http.Request) {
		writeHealth(w, http.StatusOK, "ok")
	})
	mux.HandleFunc("GET /health/ready", func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer cancel()
		if err := check(ctx); err != nil {
			writeHealth(w, http.StatusServiceUnavailable, "unavailable")
			return
		}
		writeHealth(w, http.StatusOK, "ok")
	})
	return mux
}

func writeHealth(w http.ResponseWriter, status int, state string) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_, _ = w.Write([]byte(`{"status":"` + state + `"}` + "\n"))
}
