package main

import (
	"context"
	"log"
	"os"
	"os/signal"
	"syscall"

	"ledger/internal/store/postgres"
)

func main() {
	url := os.Getenv("DATABASE_URL")
	if url == "" {
		log.Fatal("DATABASE_URL is required")
	}

	store, err := postgres.Open(context.Background(), url)
	if err != nil {
		log.Fatalf("database: %v", err)
	}
	defer store.Close()

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, syscall.SIGINT, syscall.SIGTERM)
	<-stop
}
