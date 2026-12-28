# fin

Double-entry ledger.
One database, one book.
Multi currency.
PostgreSQL is the book.

Each person owns their data: one database, one process, dumps under their control.

## Structure

```
cmd/api/                  loads DATABASE_URL and opens the connection
internal/domain/          aggregates, value objects, and invariants
internal/store/postgres/  pgx connection
db/schema.sql             versioned PostgreSQL schema
```

`internal/` is private to this module. `cmd/api` can import it; other projects cannot. The database connection lives there because it is application code, not a public API.

## Convention

- Amounts in minor units (`BIGINT`). Never floats.
- Debit positive, credit negative.
- Within a journal entry, `SUM(amount_minor) = 0` per currency and `SUM(base_amount_minor) = 0`.
- Savings and investment are transfers between `asset` accounts.
- Account hierarchy lives in `parent_id` + `account_closure`.
- One PostgreSQL database holds one book. Book name, base currency, and fiscal country live in the single `book` row.

## Local setup

```bash
createdb fin
export DATABASE_URL='postgres://localhost:5432/fin?sslmode=disable'
psql "$DATABASE_URL" -f db/schema.sql
go test ./...
go run ./cmd/api
```

## Own your data

The book lives in a PostgreSQL database you run. Back it up with:

```bash
pg_dump "$DATABASE_URL" > fin.dump
```

A second person keeps a separate book with a separate database and process:

```bash
createdb fin_partner
export DATABASE_URL='postgres://localhost:5432/fin_partner?sslmode=disable'
psql "$DATABASE_URL" -f db/schema.sql
go run ./cmd/api
```
