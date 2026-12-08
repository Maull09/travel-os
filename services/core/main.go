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

	"travelos/core/catalog"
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
	router := http.NewServeMux()
	router.Handle("/health/", healthHandler(func(ctx context.Context) error { return checkSchema(ctx, db) }))
	identity.RegisterRoutes(router, db, origin)
	catalog.RegisterRoutes(router, db, origin)
	trips.RegisterRoutes(router, db, origin)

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

func checkSchema(ctx context.Context, db *sql.DB) error {
	var migrated bool
	err := db.QueryRowContext(ctx, "SELECT count(*) = 6 FROM public.schema_migrations WHERE version BETWEEN 1 AND 6").Scan(&migrated)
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
