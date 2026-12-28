package db

import "embed"

// FS holds the schema and demo seed applied by the CLI.
//
//go:embed schema.sql seed.sql
var FS embed.FS
