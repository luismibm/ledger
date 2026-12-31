package httpapi

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"ledger/internal/auth"
	"ledger/internal/store/postgres"

	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	casaTenant   = "11111111-1111-4111-8111-000000000001"
	partnerBook  = "11111111-1111-4111-8111-000000000002"
	checkingAcct = "11111111-1111-4111-8111-000000000212"
	salaryAcct   = "11111111-1111-4111-8111-000000000240"
	expenseRoot  = "11111111-1111-4111-8111-000000000204"
	ownerToken   = "owner-token"
	partnerToken = "partner-token"
	viewerToken  = "viewer-token"
)

type stubVerifier map[string]auth.Identity

func (s stubVerifier) Verify(_ context.Context, token string) (auth.Identity, error) {
	identity, ok := s[token]
	if !ok {
		return auth.Identity{}, fmt.Errorf("unknown token")
	}
	return identity, nil
}

func testVerifier() stubVerifier {
	return stubVerifier{
		ownerToken:   {Subject: "11111111-1111-4111-8111-00000000a011", Email: "demo-owner@ledger.local"},
		partnerToken: {Subject: "11111111-1111-4111-8111-00000000a012", Email: "demo-partner@ledger.local"},
		viewerToken:  {Subject: "11111111-1111-4111-8111-00000000a013", Email: "demo-viewer@ledger.local"},
	}
}

const testMasterKey = "MDEyMzQ1Njc4OTAxMjM0NTY3ODkwMTIzNDU2Nzg5MDE="
const fixtureIndexaKey = "idxa-fixture-not-real"

func testAPI(t *testing.T) http.Handler {
	t.Helper()
	t.Setenv("LEDGER_MASTER_KEY", testMasterKey)
	url := testDatabaseURL()
	store, err := postgres.Open(context.Background(), url)
	if err != nil {
		t.Skipf("postgres unavailable: %v", err)
	}
	t.Cleanup(store.Close)
	ctx := context.Background()
	if err := store.Migrate(ctx); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	if err := store.Seed(ctx); err != nil {
		t.Fatalf("seed: %v", err)
	}
	return New(store, testVerifier()).Handler()
}

func testDatabaseURL() string {
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		url = os.Getenv("DATABASE_URL")
	}
	if url == "" {
		url = "postgres://localhost:5432/ledger_test?sslmode=disable"
	}
	return url
}

func doJSON(t *testing.T, h http.Handler, method, path, token string, body any) *httptest.ResponseRecorder {
	t.Helper()
	var buf bytes.Buffer
	if body != nil {
		if err := json.NewEncoder(&buf).Encode(body); err != nil {
			t.Fatal(err)
		}
	}
	req := httptest.NewRequest(method, path, &buf)
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func TestHealthz(t *testing.T) {
	h := testAPI(t)
	rec := doJSON(t, h, http.MethodGet, "/api/healthz", "", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("status %d body %s", rec.Code, rec.Body.String())
	}
}

func TestBooksRequireIdentity(t *testing.T) {
	h := testAPI(t)
	rec := doJSON(t, h, http.MethodGet, "/api/books", "", nil)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("status %d", rec.Code)
	}
	rec = doJSON(t, h, http.MethodGet, "/api/books", "not-a-session", nil)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("invalid token status %d", rec.Code)
	}
}

func TestOwnerListsCasaAndCannotReadPartnerBook(t *testing.T) {
	h := testAPI(t)
	rec := doJSON(t, h, http.MethodGet, "/api/me", ownerToken, nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("me status %d body %s", rec.Code, rec.Body.String())
	}
	var me struct {
		Email  string `json:"email"`
		AuthID string `json:"auth_id"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &me); err != nil {
		t.Fatal(err)
	}
	if me.Email != "demo-owner@ledger.local" || me.AuthID != "11111111-1111-4111-8111-00000000a011" {
		t.Fatalf("me %+v", me)
	}

	rec = doJSON(t, h, http.MethodGet, "/api/books", ownerToken, nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("status %d body %s", rec.Code, rec.Body.String())
	}
	var payload struct {
		Books []struct {
			ID   string `json:"id"`
			Role string `json:"role"`
		} `json:"books"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &payload); err != nil {
		t.Fatal(err)
	}
	if len(payload.Books) != 1 || payload.Books[0].ID != casaTenant || payload.Books[0].Role != "owner" {
		t.Fatalf("books %+v", payload.Books)
	}

	rec = doJSON(t, h, http.MethodGet, "/api/books/"+partnerBook+"/accounts", ownerToken, nil)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("partner book status %d body %s", rec.Code, rec.Body.String())
	}
}

func TestMemberCanReadCasa(t *testing.T) {
	h := testAPI(t)
	rec := doJSON(t, h, http.MethodGet, "/api/books/"+casaTenant+"/journals", partnerToken, nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("member journals status %d body %s", rec.Code, rec.Body.String())
	}
}

func TestViewerCannotPost(t *testing.T) {
	h := testAPI(t)
	insertViewer(t)

	rec := doJSON(t, h, http.MethodGet, "/api/books/"+casaTenant+"/balances", viewerToken, nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("viewer read status %d body %s", rec.Code, rec.Body.String())
	}
	rec = doJSON(t, h, http.MethodPost, "/api/books/"+casaTenant+"/journals", viewerToken, map[string]any{
		"tx_date":     "2027-02-02",
		"description": "Viewer post",
		"postings": []map[string]any{
			{"account_id": checkingAcct, "amount_minor": 100, "currency": "EUR"},
			{"account_id": salaryAcct, "amount_minor": -100, "currency": "EUR"},
		},
	})
	if rec.Code != http.StatusForbidden {
		t.Fatalf("viewer post status %d body %s", rec.Code, rec.Body.String())
	}
}

func insertViewer(t *testing.T) {
	t.Helper()
	pool, err := pgxpool.New(context.Background(), testDatabaseURL())
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	ctx := context.Background()
	if _, err := pool.Exec(ctx, `
		INSERT INTO users (id, email, display_name)
		VALUES ('11111111-1111-4111-8111-000000000013', 'demo-viewer@ledger.local', 'Demo Viewer')
	`); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `
		INSERT INTO tenant_memberships (tenant_id, user_id, role)
		VALUES ($1, '11111111-1111-4111-8111-000000000013', 'viewer')
	`, casaTenant); err != nil {
		t.Fatal(err)
	}
}

func TestCashFlowAndExpenseRollup(t *testing.T) {
	h := testAPI(t)
	rec := doJSON(t, h, http.MethodGet, "/api/books/"+casaTenant+"/cashflow?from=2027-01-01&to=2027-01-31", ownerToken, nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("cashflow status %d body %s", rec.Code, rec.Body.String())
	}
	var flow postgres.CashFlow
	if err := json.Unmarshal(rec.Body.Bytes(), &flow); err != nil {
		t.Fatal(err)
	}
	if flow.IncomeMinor != 185000 || flow.ExpenseMinor != 10650 || flow.SavingsInvestmentMinor != 30000 || flow.SurplusMinor != 174350 {
		t.Fatalf("cashflow %+v", flow)
	}

	rec = doJSON(t, h, http.MethodGet, "/api/books/"+casaTenant+"/rollup?account_id="+expenseRoot+"&from=2027-01-01&to=2027-01-31", ownerToken, nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("rollup status %d body %s", rec.Code, rec.Body.String())
	}
	var payload struct {
		Rows []postgres.RollupRow `json:"rows"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &payload); err != nil {
		t.Fatal(err)
	}
	if len(payload.Rows) == 0 || payload.Rows[0].RowKind != "branch" || payload.Rows[0].AmountMinor != 10650 {
		t.Fatalf("rollup %+v", payload.Rows)
	}
}

func TestOwnerManagesMembersAndViewerCannot(t *testing.T) {
	h := testAPI(t)
	insertViewer(t)

	rec := doJSON(t, h, http.MethodGet, "/api/books/"+casaTenant+"/members", ownerToken, nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("list members status %d body %s", rec.Code, rec.Body.String())
	}

	rec = doJSON(t, h, http.MethodPost, "/api/books/"+casaTenant+"/members", viewerToken, map[string]any{
		"email": "guest@ledger.local",
		"role":  "viewer",
	})
	if rec.Code != http.StatusForbidden {
		t.Fatalf("viewer manage status %d body %s", rec.Code, rec.Body.String())
	}

	rec = doJSON(t, h, http.MethodPost, "/api/books/"+casaTenant+"/members", ownerToken, map[string]any{
		"email": "guest@ledger.local",
		"role":  "viewer",
	})
	if rec.Code != http.StatusOK {
		t.Fatalf("add member status %d body %s", rec.Code, rec.Body.String())
	}
}

func TestCreatePostedJournalAndBalances(t *testing.T) {
	h := testAPI(t)
	rec := doJSON(t, h, http.MethodPost, "/api/books/"+casaTenant+"/journals", ownerToken, map[string]any{
		"tx_date":     "2027-02-01",
		"description": "Nomina febrero",
		"postings": []map[string]any{
			{"account_id": checkingAcct, "amount_minor": 10000, "currency": "EUR"},
			{"account_id": salaryAcct, "amount_minor": -10000, "currency": "EUR"},
		},
	})
	if rec.Code != http.StatusCreated {
		t.Fatalf("create status %d body %s", rec.Code, rec.Body.String())
	}

	rec = doJSON(t, h, http.MethodGet, "/api/books/"+casaTenant+"/balances", ownerToken, nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("balances status %d body %s", rec.Code, rec.Body.String())
	}
	var payload struct {
		Balances []postgres.AccountBalance `json:"balances"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &payload); err != nil {
		t.Fatal(err)
	}
	var checking int64
	for _, b := range payload.Balances {
		if string(b.AccountID) == checkingAcct {
			checking = b.BalanceMinor
		}
	}
	// opening 250000 + salary 185000 - indexa 30000 - groceries 4250 - dinner 6400 + feb 10000
	if checking != 404350 {
		t.Fatalf("checking balance %d", checking)
	}
}

func TestOwnerSavesIndexaKeyAndNeverSeesSecretAgain(t *testing.T) {
	h := testAPI(t)

	rec := doJSON(t, h, http.MethodPut, "/api/books/"+casaTenant+"/indexa-key", ownerToken, map[string]any{
		"api_key": fixtureIndexaKey,
	})
	if rec.Code != http.StatusOK && rec.Code != http.StatusCreated {
		t.Fatalf("save status %d body %s", rec.Code, rec.Body.String())
	}
	if strings.Contains(rec.Body.String(), fixtureIndexaKey) {
		t.Fatalf("save response leaked secret: %s", rec.Body.String())
	}
	var saved struct {
		Provider   string  `json:"provider"`
		Configured bool    `json:"configured"`
		Prefix     string  `json:"prefix"`
		CreatedAt  string  `json:"created_at"`
		RotatedAt  *string `json:"rotated_at"`
		APIKey     string  `json:"api_key"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &saved); err != nil {
		t.Fatal(err)
	}
	if saved.APIKey != "" {
		t.Fatal("save response must not include api_key")
	}
	if saved.Provider != "indexa" || !saved.Configured || saved.Prefix != "idxa" || saved.CreatedAt == "" {
		t.Fatalf("save payload %+v", saved)
	}

	rec = doJSON(t, h, http.MethodGet, "/api/books/"+casaTenant+"/indexa-key", ownerToken, nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("list status %d body %s", rec.Code, rec.Body.String())
	}
	if strings.Contains(rec.Body.String(), fixtureIndexaKey) {
		t.Fatalf("list response leaked secret: %s", rec.Body.String())
	}
	var listed struct {
		Prefix    string `json:"prefix"`
		CreatedAt string `json:"created_at"`
		APIKey    string `json:"api_key"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &listed); err != nil {
		t.Fatal(err)
	}
	if listed.APIKey != "" || listed.Prefix != "idxa" || listed.CreatedAt == "" {
		t.Fatalf("list payload %+v body %s", listed, rec.Body.String())
	}
}

func TestMemberAndViewerCannotReadIndexaKey(t *testing.T) {
	h := testAPI(t)
	insertViewer(t)
	rec := doJSON(t, h, http.MethodPut, "/api/books/"+casaTenant+"/indexa-key", ownerToken, map[string]any{
		"api_key": fixtureIndexaKey,
	})
	if rec.Code != http.StatusOK && rec.Code != http.StatusCreated {
		t.Fatalf("owner save status %d body %s", rec.Code, rec.Body.String())
	}

	for _, token := range []string{partnerToken, viewerToken} {
		rec = doJSON(t, h, http.MethodGet, "/api/books/"+casaTenant+"/indexa-key", token, nil)
		if rec.Code != http.StatusForbidden {
			t.Fatalf("read with %s status %d body %s", token, rec.Code, rec.Body.String())
		}
		if strings.Contains(rec.Body.String(), fixtureIndexaKey) {
			t.Fatalf("forbidden read leaked secret: %s", rec.Body.String())
		}
		rec = doJSON(t, h, http.MethodPut, "/api/books/"+casaTenant+"/indexa-key", token, map[string]any{
			"api_key": fixtureIndexaKey,
		})
		if rec.Code != http.StatusForbidden {
			t.Fatalf("write with %s status %d body %s", token, rec.Code, rec.Body.String())
		}
		rec = doJSON(t, h, http.MethodDelete, "/api/books/"+casaTenant+"/indexa-key", token, nil)
		if rec.Code != http.StatusForbidden {
			t.Fatalf("delete with %s status %d body %s", token, rec.Code, rec.Body.String())
		}
	}
}

func TestOtherBookCannotReadIndexaKey(t *testing.T) {
	h := testAPI(t)
	rec := doJSON(t, h, http.MethodPut, "/api/books/"+casaTenant+"/indexa-key", ownerToken, map[string]any{
		"api_key": fixtureIndexaKey,
	})
	if rec.Code != http.StatusOK && rec.Code != http.StatusCreated {
		t.Fatalf("owner save status %d body %s", rec.Code, rec.Body.String())
	}

	rec = doJSON(t, h, http.MethodGet, "/api/books/"+casaTenant+"/indexa-key", partnerToken, nil)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("partner reading casa key status %d body %s", rec.Code, rec.Body.String())
	}

	rec = doJSON(t, h, http.MethodGet, "/api/books/"+partnerBook+"/indexa-key", ownerToken, nil)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("casa owner reading partner key status %d body %s", rec.Code, rec.Body.String())
	}

	rec = doJSON(t, h, http.MethodGet, "/api/books/"+partnerBook+"/indexa-key", partnerToken, nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("partner owner list status %d body %s", rec.Code, rec.Body.String())
	}
	if strings.Contains(rec.Body.String(), fixtureIndexaKey) {
		t.Fatalf("partner list leaked casa secret: %s", rec.Body.String())
	}
	var listed struct {
		Configured bool   `json:"configured"`
		Prefix     string `json:"prefix"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &listed); err != nil {
		t.Fatal(err)
	}
	if listed.Configured || listed.Prefix != "" {
		t.Fatalf("partner book must not inherit casa key: %+v", listed)
	}
}

func TestOwnerCanRotateAndDeleteIndexaKey(t *testing.T) {
	h := testAPI(t)
	rec := doJSON(t, h, http.MethodPut, "/api/books/"+casaTenant+"/indexa-key", ownerToken, map[string]any{
		"api_key": fixtureIndexaKey,
	})
	if rec.Code != http.StatusOK && rec.Code != http.StatusCreated {
		t.Fatalf("save status %d body %s", rec.Code, rec.Body.String())
	}

	rec = doJSON(t, h, http.MethodPut, "/api/books/"+casaTenant+"/indexa-key", ownerToken, map[string]any{
		"api_key": "idxa-rotated-fixture",
	})
	if rec.Code != http.StatusOK && rec.Code != http.StatusCreated {
		t.Fatalf("rotate status %d body %s", rec.Code, rec.Body.String())
	}
	if strings.Contains(rec.Body.String(), "idxa-rotated-fixture") || strings.Contains(rec.Body.String(), fixtureIndexaKey) {
		t.Fatalf("rotate response leaked secret: %s", rec.Body.String())
	}
	var rotated struct {
		Prefix    string  `json:"prefix"`
		RotatedAt *string `json:"rotated_at"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &rotated); err != nil {
		t.Fatal(err)
	}
	if rotated.Prefix != "idxa" || rotated.RotatedAt == nil || *rotated.RotatedAt == "" {
		t.Fatalf("rotate payload %+v", rotated)
	}

	rec = doJSON(t, h, http.MethodDelete, "/api/books/"+casaTenant+"/indexa-key", ownerToken, nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("delete status %d body %s", rec.Code, rec.Body.String())
	}

	rec = doJSON(t, h, http.MethodGet, "/api/books/"+casaTenant+"/indexa-key", ownerToken, nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("list after delete status %d body %s", rec.Code, rec.Body.String())
	}
	var listed struct {
		Configured bool `json:"configured"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &listed); err != nil {
		t.Fatal(err)
	}
	if listed.Configured {
		t.Fatal("deleted key must not stay configured")
	}
}
