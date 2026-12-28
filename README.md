# ledger

Double-entry ledger.
Multi-tenant.
Multi currency.
PostgreSQL is the book.

A tenant is one book. A user can belong to several books: personal, partner, or shared household. Access is a membership with role `owner`, `member`, or `viewer`.

The domain and PostgreSQL are the source of truth. React is a client.

Phases and the hosted end state live in [CHANGELOG.md](CHANGELOG.md).

## Structure

```
cmd/api/                  loads DATABASE_URL and opens the connection
cmd/ledger/               apply the schema and seed the demo books
internal/domain/          aggregates, value objects, and invariants
internal/store/postgres/  pgx connection, migrate, and seed
db/schema.sql             PostgreSQL schema
db/seed.sql               demo books Casa and Partner
```

`internal/` is private to this module. `cmd/api` can import it; other projects cannot. The database connection lives there because it is application code, not a public API. `migrate` recreates the `public` schema.

## Convention

- Amounts in minor units (`BIGINT`). Never floats.
- Debit positive, credit negative.
- Within a journal entry, `SUM(amount_minor) = 0` per currency and `SUM(base_amount_minor) = 0`.
- Savings and investment are transfers between `asset` accounts.
- Account hierarchy lives in `parent_id` + `account_closure`.
- Isolation is by tenant. Every child row of a book carries `tenant_id`.

## Roles

- `owner`: read, post, and manage members
- `member`: read and post
- `viewer`: read

## Local setup

```bash
createdb ledger
createdb ledger_test
export DATABASE_URL='postgres://localhost:5432/ledger?sslmode=disable'
go run ./cmd/ledger migrate
go run ./cmd/ledger seed
go test ./...
go run ./cmd/api
```

`go test` uses `TEST_DATABASE_URL`, then `DATABASE_URL`, then `postgres://localhost:5432/ledger_test?sslmode=disable`. Tests skip when Postgres is unavailable. Seed is re-runnable.

## Hosted end state

React and the Go API on Vercel Hobby. PostgreSQL on Supabase Free.

The Go API reads `DATABASE_URL` through the Supabase transaction pooler. Login stays outside the `users` table and binds to `users.email`.

## Own your data

The books live in a PostgreSQL database you control. Back it up with:

```bash
pg_dump "$DATABASE_URL" > ledger.dump
```
