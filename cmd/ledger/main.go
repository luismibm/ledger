package main

import (
	"context"
	"fmt"
	"os"

	"ledger/internal/auth"
	"ledger/internal/store/postgres"
)

func main() {
	if len(os.Args) < 2 {
		fmt.Fprintf(os.Stderr, "usage: ledger <migrate|upgrade|seed>\n")
		os.Exit(2)
	}

	ctx := context.Background()
	store, err := postgres.Open(ctx, postgres.DatabaseURL())
	if err != nil {
		fmt.Fprintf(os.Stderr, "database: %v\n", err)
		os.Exit(1)
	}
	defer store.Close()

	switch os.Args[1] {
	case "migrate":
		if err := store.Migrate(ctx); err != nil {
			fmt.Fprintf(os.Stderr, "migrate: %v\n", err)
			os.Exit(1)
		}
		fmt.Println("schema applied")
	case "upgrade":
		if err := store.Upgrade(ctx); err != nil {
			fmt.Fprintf(os.Stderr, "upgrade: %v\n", err)
			os.Exit(1)
		}
		fmt.Println("migrations applied")
	case "seed":
		if err := store.Seed(ctx); err != nil {
			fmt.Fprintf(os.Stderr, "seed: %v\n", err)
			os.Exit(1)
		}
		if err := auth.EnsureDemoOwnerFromEnv(ctx); err != nil {
			fmt.Fprintf(os.Stderr, "seed auth: %v\n", err)
			os.Exit(1)
		}
		fmt.Println("demo books seeded")
	default:
		fmt.Fprintf(os.Stderr, "unknown command %q\nusage: ledger <migrate|upgrade|seed>\n", os.Args[1])
		os.Exit(2)
	}
}
