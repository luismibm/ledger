package main

import (
	"context"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"ledger/internal/auth"
	"ledger/internal/httpapi"
	"ledger/internal/store/postgres"
)

func main() {
	ctx := context.Background()
	store, err := postgres.Open(ctx, postgres.DatabaseURL())
	if err != nil {
		log.Fatalf("database: %v", err)
	}
	defer store.Close()

	verifier, err := auth.NewSupabaseFromEnv()
	if err != nil {
		log.Fatalf("auth: %v", err)
	}

	addr := listenAddr()
	srv := &http.Server{
		Addr:              addr,
		Handler:           httpapi.New(store, verifier).Handler(),
		ReadHeaderTimeout: 5 * time.Second,
	}

	go func() {
		log.Printf("api listening on %s", addr)
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Fatalf("listen: %v", err)
		}
	}()

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, syscall.SIGINT, syscall.SIGTERM)
	<-stop

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_ = srv.Shutdown(shutdownCtx)
}

func listenAddr() string {
	if port := os.Getenv("PORT"); port != "" {
		return ":" + port
	}
	if addr := os.Getenv("HTTP_ADDR"); addr != "" {
		return addr
	}
	return ":8080"
}
