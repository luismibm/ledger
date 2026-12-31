# ledger

Double-entry ledger.
Multi-tenant.
Multi currency.
PostgreSQL is the book.

A tenant is one book. A user can belong to several books: personal, partner, or shared household. Access is a membership with role `owner`, `member`, or `viewer`.

The domain and PostgreSQL are the source of truth. The Next.js PWA is a client.

Phases and the hosted end state live in [CHANGELOG.md](CHANGELOG.md).

## Structure

```
cmd/api/                  HTTP API on PORT (default :8080)
cmd/ledger/               apply the schema, additive upgrades, and seed the demo books
internal/auth/            Supabase Auth JWT verification
internal/domain/          aggregates, value objects, and invariants
internal/httpapi/         JSON routes and membership checks
internal/store/postgres/  pgx connection, migrate, seed, and queries
db/schema.sql             PostgreSQL schema
db/seed.sql               demo books Casa and Partner
web/                      Next.js PWA
```

`internal/` is private to this module. `cmd/api` can import it; other projects cannot. The database connection lives there because it is application code, not a public API. `migrate` recreates the `public` schema and is for local reset only. Production applies additive files with `ledger upgrade`.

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
export SUPABASE_URL='https://PROJECT_ID.supabase.co'
export SUPABASE_PUBLISHABLE_KEY='sb_publishable_...'
export SUPABASE_SECRET_KEY='sb_secret_...'
export DEMO_OWNER_PASSWORD='choose-a-local-demo-password'
export LEDGER_MASTER_KEY='replace-with-base64-32-byte-key'
go run ./cmd/ledger migrate
go run ./cmd/ledger seed
go test ./cmd/... ./internal/... ./db
go run ./cmd/api
```

`go test` uses `TEST_DATABASE_URL`, then `DATABASE_URL`, then `postgres://localhost:5432/ledger_test?sslmode=disable`. Tests skip when Postgres is unavailable. Seed is re-runnable.

The API listens on `PORT`, then `HTTP_ADDR`, then `:8080`.

Sign in with Supabase Auth. Send the access token on every request except health:

```bash
curl -s localhost:8080/api/healthz
curl -s -H "Authorization: Bearer $ACCESS_TOKEN" localhost:8080/api/me
curl -s -H "Authorization: Bearer $ACCESS_TOKEN" localhost:8080/api/books
```

The API verifies the JWT with Supabase (`GetClaims`: JWKS for asymmetric keys, Auth server fallback for legacy HS256). It binds `users.auth_id` to the token subject and `users.email` to the token email. Demo rows match on email the first time that address signs in. Credentials stay in Supabase Auth.

The Indexa API key belongs to a book, not to the login account. Only the book owner can save, rotate, list, or delete it. After save the API returns a prefix and dates. The server encrypts the key with `LEDGER_MASTER_KEY` before it is stored. Apply that table on an existing database with `go run ./cmd/ledger upgrade`. Do not run `ledger migrate` against production: that command drops the schema.

| Method | Path | Access |
| --- | --- | --- |
| GET | `/api/healthz` | public |
| GET | `/api/me` | authenticated user |
| GET, POST | `/api/books` | authenticated user |
| GET | `/api/books/{id}` | membership |
| GET, POST | `/api/books/{id}/accounts` | read / post |
| GET | `/api/books/{id}/accounts/{accountID}` | membership |
| GET, POST | `/api/books/{id}/journals` | read / post |
| GET | `/api/books/{id}/journals/{journalID}` | membership |
| POST | `/api/books/{id}/journals/{journalID}/post` | post |
| POST | `/api/books/{id}/journals/{journalID}/reconcile` | post |
| GET | `/api/books/{id}/balances` | membership |
| GET | `/api/books/{id}/cashflow?from=&to=` | membership |
| GET | `/api/books/{id}/rollup?account_id=&from=&to=` | membership |
| GET | `/api/books/{id}/members` | membership |
| POST | `/api/books/{id}/members` | owner |
| DELETE | `/api/books/{id}/members/{userID}` | owner |
| GET, PUT, DELETE | `/api/books/{id}/indexa-key` | owner |

Cash flow counts income, expenses, surplus, and savings moved onto `broker` asset accounts in asset-only journals.

## Web app

```bash
cd web
cp .env.example .env.local
npm install
npm run dev
```

Open `http://localhost:3000`. The PWA talks to the Go API through `/api`. On the iPhone, add it to the home screen.

## Hosted end state

A Next.js PWA and the Go API in one Vercel project, same git repo, two services. `/api` goes to Go and the rest to Next.js. PostgreSQL and Auth stay on Supabase Free.

The Go API reads `DATABASE_URL` through the Supabase transaction pooler. Login stays outside the `users` table and binds to `users.email`.

## Production migrations

Merge [PR #3](https://github.com/luismibm/ledger/pull/3) first. That change adds `ledger upgrade` and the additive SQL. Then merge the workflow in `.github/workflows/upgrade.yml`.

Set the GitHub Actions secret `DATABASE_URL` once. The CLI reads only `DATABASE_URL`. Use a direct Postgres connection or the Supabase session pooler (port 5432). GitHub-hosted runners are IPv4; the session pooler is the usual choice when the direct host is IPv6-only. The Vercel API uses `DATABASE_URL` through the transaction pooler (port 6543). That 6543 URL is for the API.

After this workflow is on `main`, every update of `main` runs the job: check out that commit, install Go, fail if the `DATABASE_URL` secret is missing, then `go run ./cmd/ledger upgrade` against production Supabase Postgres. `workflow_dispatch` reruns the same job. The job applies pending additive migrations. It never runs `ledger migrate` and it never applies `db/schema.sql`. The workflow does not print the connection string.

Vercel still needs `LEDGER_MASTER_KEY` as a runtime secret. The migration does not use that key.

## Own your data

The books live in a PostgreSQL database you control. Back it up with:

```bash
pg_dump "$DATABASE_URL" > ledger.dump
```
