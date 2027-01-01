package db

import "embed"

// FS holds the schema, additive migrations, and demo seed applied by the CLI.
//
//go:embed schema.sql seed.sql migrations/*.sql
var FS embed.FS
