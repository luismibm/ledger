package postgres

import (
	"context"
	"os"
	"strings"
	"testing"
)

const (
	casaTenant    = "11111111-1111-4111-8111-000000000001"
	partnerTenant = "11111111-1111-4111-8111-000000000002"
	checkingAcct  = "11111111-1111-4111-8111-000000000212"
	salaryAcct    = "11111111-1111-4111-8111-000000000240"
	partnerCash   = "11111111-1111-4111-8111-000000000311"
)

func testStore(t *testing.T) *Store {
	t.Helper()
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		url = os.Getenv("DATABASE_URL")
	}
	if url == "" {
		url = "postgres://localhost:5432/ledger_test?sslmode=disable"
	}
	store, err := Open(context.Background(), url)
	if err != nil {
		t.Skipf("postgres unavailable: %v", err)
	}
	t.Cleanup(store.Close)
	return store
}

func seedBooks(t *testing.T, store *Store) {
	t.Helper()
	ctx := context.Background()
	if err := store.Migrate(ctx); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	if err := store.Seed(ctx); err != nil {
		t.Fatalf("seed: %v", err)
	}
}

func TestMigrateAndSeedDemoBooks(t *testing.T) {
	store := testStore(t)
	seedBooks(t, store)
	ctx := context.Background()

	var tenants, users, memberships, journals int
	if err := store.pool.QueryRow(ctx, `SELECT count(*) FROM tenants`).Scan(&tenants); err != nil {
		t.Fatal(err)
	}
	if err := store.pool.QueryRow(ctx, `SELECT count(*) FROM users`).Scan(&users); err != nil {
		t.Fatal(err)
	}
	if err := store.pool.QueryRow(ctx, `SELECT count(*) FROM tenant_memberships`).Scan(&memberships); err != nil {
		t.Fatal(err)
	}
	if err := store.pool.QueryRow(ctx, `SELECT count(*) FROM transactions`).Scan(&journals); err != nil {
		t.Fatal(err)
	}
	if tenants != 2 || users != 2 || memberships != 3 || journals != 6 {
		t.Fatalf("tenants=%d users=%d memberships=%d journals=%d", tenants, users, memberships, journals)
	}

	var depth int
	err := store.pool.QueryRow(ctx, `
		SELECT depth
		  FROM account_closure
		 WHERE tenant_id = $1
		   AND ancestor_id = '11111111-1111-4111-8111-000000000201'
		   AND descendant_id = $2
	`, casaTenant, checkingAcct).Scan(&depth)
	if err != nil {
		t.Fatal(err)
	}
	if depth != 2 {
		t.Fatalf("checking depth %d, want 2", depth)
	}
}

func TestRejectsUnbalancedPostedJournal(t *testing.T) {
	store := testStore(t)
	seedBooks(t, store)
	ctx := context.Background()

	tx, err := store.pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)

	_, err = tx.Exec(ctx, `
		INSERT INTO transactions (id, tenant_id, tx_date, status, description)
		VALUES ('11111111-1111-4111-8111-000000000901', $1, DATE '2027-02-01', 'posted', 'Broken')
	`, casaTenant)
	if err != nil {
		t.Fatal(err)
	}
	_, err = tx.Exec(ctx, `
		INSERT INTO postings (tenant_id, transaction_id, account_id, amount_minor, currency, base_amount_minor, line_order)
		VALUES
		  ($1, '11111111-1111-4111-8111-000000000901', $2, 100, 'EUR', 100, 1),
		  ($1, '11111111-1111-4111-8111-000000000901', $3, -40, 'EUR', -40, 2)
	`, casaTenant, checkingAcct, salaryAcct)
	if err != nil {
		t.Fatal(err)
	}
	if err := tx.Commit(ctx); err == nil {
		t.Fatal("expected unbalanced journal to fail")
	} else if !strings.Contains(err.Error(), "unbalanced") {
		t.Fatalf("got %v", err)
	}
}

func TestRejectsCrossTenantPosting(t *testing.T) {
	store := testStore(t)
	seedBooks(t, store)
	ctx := context.Background()

	tx, err := store.pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)

	_, err = tx.Exec(ctx, `
		INSERT INTO transactions (id, tenant_id, tx_date, status, description)
		VALUES ('11111111-1111-4111-8111-000000000902', $1, DATE '2027-02-01', 'pending', 'Cross tenant')
	`, casaTenant)
	if err != nil {
		t.Fatal(err)
	}
	_, err = tx.Exec(ctx, `
		INSERT INTO postings (tenant_id, transaction_id, account_id, amount_minor, currency, base_amount_minor, line_order)
		VALUES ($1, '11111111-1111-4111-8111-000000000902', $2, 500, 'EUR', 500, 1)
	`, casaTenant, partnerCash)
	if err == nil {
		t.Fatal("expected cross-tenant posting to fail")
	}
}

func TestRejectsPostedJournalWithOneLine(t *testing.T) {
	store := testStore(t)
	seedBooks(t, store)
	ctx := context.Background()

	tx, err := store.pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)

	_, err = tx.Exec(ctx, `
		INSERT INTO transactions (id, tenant_id, tx_date, status, description)
		VALUES ('11111111-1111-4111-8111-000000000903', $1, DATE '2027-02-01', 'posted', 'Solo')
	`, casaTenant)
	if err != nil {
		t.Fatal(err)
	}
	_, err = tx.Exec(ctx, `
		INSERT INTO postings (tenant_id, transaction_id, account_id, amount_minor, currency, base_amount_minor, line_order)
		VALUES ($1, '11111111-1111-4111-8111-000000000903', $2, 100, 'EUR', 100, 1)
	`, casaTenant, checkingAcct)
	if err != nil {
		t.Fatal(err)
	}
	if err := tx.Commit(ctx); err == nil {
		t.Fatal("expected posted journal with one line to fail")
	}
}

func TestReconciledJournalIsImmutable(t *testing.T) {
	store := testStore(t)
	seedBooks(t, store)
	ctx := context.Background()

	_, err := store.pool.Exec(ctx, `
		UPDATE transactions
		   SET status = 'reconciled'
		 WHERE tenant_id = $1
		   AND id = '11111111-1111-4111-8111-000000000501'
	`, casaTenant)
	if err != nil {
		t.Fatal(err)
	}

	_, err = store.pool.Exec(ctx, `
		UPDATE transactions
		   SET description = 'changed'
		 WHERE tenant_id = $1
		   AND id = '11111111-1111-4111-8111-000000000501'
	`, casaTenant)
	if err == nil {
		t.Fatal("expected reconciled journal to stay immutable")
	}
}

func TestSeedIsReRunnable(t *testing.T) {
	store := testStore(t)
	seedBooks(t, store)
	if err := store.Seed(context.Background()); err != nil {
		t.Fatalf("second seed: %v", err)
	}
}

func TestUpgradeAddsProviderCredentialsWithoutWiping(t *testing.T) {
	store := testStore(t)
	seedBooks(t, store)
	ctx := context.Background()

	var tenantsBefore int
	if err := store.pool.QueryRow(ctx, `SELECT count(*) FROM tenants`).Scan(&tenantsBefore); err != nil {
		t.Fatal(err)
	}
	if tenantsBefore != 2 {
		t.Fatalf("tenants before %d", tenantsBefore)
	}

	if _, err := store.pool.Exec(ctx, `DROP TABLE IF EXISTS provider_credentials`); err != nil {
		t.Fatal(err)
	}
	if _, err := store.pool.Exec(ctx, `DELETE FROM schema_migrations WHERE version = '001_provider_credentials'`); err != nil {
		// schema_migrations may not exist yet on this assertion path; Upgrade must create it.
		if !strings.Contains(err.Error(), "schema_migrations") {
			t.Fatal(err)
		}
	}

	if err := store.Upgrade(ctx); err != nil {
		t.Fatalf("upgrade: %v", err)
	}

	var tenantsAfter, books int
	if err := store.pool.QueryRow(ctx, `SELECT count(*) FROM tenants`).Scan(&tenantsAfter); err != nil {
		t.Fatal(err)
	}
	if tenantsAfter != tenantsBefore {
		t.Fatalf("upgrade wiped tenants: before %d after %d", tenantsBefore, tenantsAfter)
	}
	if err := store.pool.QueryRow(ctx, `SELECT count(*) FROM tenants WHERE name = 'Casa'`).Scan(&books); err != nil {
		t.Fatal(err)
	}
	if books != 1 {
		t.Fatal("Casa book missing after upgrade")
	}

	var table string
	if err := store.pool.QueryRow(ctx, `SELECT to_regclass('public.provider_credentials')`).Scan(&table); err != nil {
		t.Fatal(err)
	}
	if table != "provider_credentials" {
		t.Fatalf("provider_credentials missing after upgrade: %q", table)
	}

	if err := store.Upgrade(ctx); err != nil {
		t.Fatalf("second upgrade: %v", err)
	}
}

func TestProviderCredentialCiphertextIsNotPlaintextAndStaysOnTenant(t *testing.T) {
	store := testStore(t)
	seedBooks(t, store)
	ctx := context.Background()
	t.Setenv("LEDGER_MASTER_KEY", "MDEyMzQ1Njc4OTAxMjM0NTY3ODkwMTIzNDU2Nzg5MDE=")

	plain := "idxa-fixture-not-real"
	if _, err := store.SaveProviderCredential(ctx, casaTenant, "indexa", plain); err != nil {
		t.Fatalf("save: %v", err)
	}

	var ciphertext []byte
	var tenant string
	if err := store.pool.QueryRow(ctx, `
		SELECT tenant_id::text, ciphertext
		  FROM provider_credentials
		 WHERE tenant_id = $1
		   AND provider = 'indexa'
	`, casaTenant).Scan(&tenant, &ciphertext); err != nil {
		t.Fatal(err)
	}
	if tenant != casaTenant {
		t.Fatalf("stored tenant %s", tenant)
	}
	if strings.Contains(string(ciphertext), plain) {
		t.Fatal("database stored the Indexa key in plaintext")
	}

	got, err := store.ProviderSecret(ctx, casaTenant, "indexa")
	if err != nil {
		t.Fatal(err)
	}
	if got != plain {
		t.Fatalf("decrypt %q", got)
	}

	if _, err := store.ProviderSecret(ctx, partnerTenant, "indexa"); err == nil {
		t.Fatal("partner book must not decrypt Casa's Indexa key")
	}

	meta, err := store.ProviderCredentialMeta(ctx, partnerTenant, "indexa")
	if err != nil {
		t.Fatal(err)
	}
	if meta.Configured {
		t.Fatal("partner book listed Casa's Indexa key")
	}
}
