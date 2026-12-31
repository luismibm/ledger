package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"ledger/internal/auth"
	"ledger/internal/domain"
	"ledger/internal/store/postgres"
)

// Ledger is the persistence the HTTP API needs.
type Ledger interface {
	Ping(ctx context.Context) error
	EnsureUser(ctx context.Context, authID domain.ID, email domain.Email, displayName string) (domain.User, error)
	Membership(ctx context.Context, tenantID, userID domain.ID) (domain.Membership, error)
	ListBooks(ctx context.Context, userID domain.ID) ([]postgres.Book, error)
	BookByID(ctx context.Context, tenantID domain.ID) (domain.Tenant, error)
	CreateBook(ctx context.Context, userID domain.ID, tenant domain.Tenant) (postgres.Book, error)
	ListAccounts(ctx context.Context, tenantID domain.ID) ([]postgres.AccountRow, error)
	AccountByID(ctx context.Context, tenantID, accountID domain.ID) (postgres.AccountRow, error)
	CreateAccount(ctx context.Context, account domain.Account) (postgres.AccountRow, error)
	ListJournals(ctx context.Context, tenantID domain.ID, filter postgres.JournalFilter) ([]domain.Journal, error)
	JournalByID(ctx context.Context, tenantID, journalID domain.ID) (domain.Journal, error)
	InsertJournal(ctx context.Context, journal domain.Journal) (domain.Journal, error)
	UpdateJournalStatus(ctx context.Context, tenantID, journalID domain.ID, status domain.TxStatus) (domain.Journal, error)
	Balances(ctx context.Context, tenantID domain.ID) ([]postgres.AccountBalance, error)
	CashFlow(ctx context.Context, tenantID domain.ID, from, to time.Time) (postgres.CashFlow, error)
	Rollup(ctx context.Context, tenantID, accountID domain.ID, from, to time.Time) ([]postgres.RollupRow, error)
	ListMembers(ctx context.Context, tenantID domain.ID) ([]postgres.Member, error)
	UserByEmail(ctx context.Context, email domain.Email) (domain.User, error)
	EnsureInvitedUser(ctx context.Context, email domain.Email) (domain.User, error)
	UpsertMember(ctx context.Context, tenantID domain.ID, email domain.Email, role domain.Role) (postgres.Member, error)
	RemoveMember(ctx context.Context, tenantID, userID domain.ID) error
	CountOwners(ctx context.Context, tenantID domain.ID) (int, error)
	SaveProviderCredential(ctx context.Context, tenantID domain.ID, provider, plaintext string) (postgres.ProviderCredentialMeta, error)
	ProviderCredentialMeta(ctx context.Context, tenantID domain.ID, provider string) (postgres.ProviderCredentialMeta, error)
	DeleteProviderCredential(ctx context.Context, tenantID domain.ID, provider string) error
}

type Server struct {
	ledger   Ledger
	verifier auth.Verifier
	mux      *http.ServeMux
}

func New(ledger Ledger, verifier auth.Verifier) *Server {
	s := &Server{ledger: ledger, verifier: verifier, mux: http.NewServeMux()}
	s.mux.HandleFunc("GET /healthz", s.healthz)
	s.mux.HandleFunc("GET /api/healthz", s.healthz)
	s.mux.HandleFunc("GET /api/me", s.me)
	s.mux.HandleFunc("GET /api/books", s.listBooks)
	s.mux.HandleFunc("POST /api/books", s.createBook)
	s.mux.HandleFunc("GET /api/books/{tenantID}", s.getBook)
	s.mux.HandleFunc("GET /api/books/{tenantID}/accounts", s.listAccounts)
	s.mux.HandleFunc("POST /api/books/{tenantID}/accounts", s.createAccount)
	s.mux.HandleFunc("GET /api/books/{tenantID}/accounts/{accountID}", s.getAccount)
	s.mux.HandleFunc("GET /api/books/{tenantID}/journals", s.listJournals)
	s.mux.HandleFunc("POST /api/books/{tenantID}/journals", s.createJournal)
	s.mux.HandleFunc("GET /api/books/{tenantID}/journals/{journalID}", s.getJournal)
	s.mux.HandleFunc("POST /api/books/{tenantID}/journals/{journalID}/post", s.postJournal)
	s.mux.HandleFunc("POST /api/books/{tenantID}/journals/{journalID}/reconcile", s.reconcileJournal)
	s.mux.HandleFunc("GET /api/books/{tenantID}/balances", s.balances)
	s.mux.HandleFunc("GET /api/books/{tenantID}/cashflow", s.cashflow)
	s.mux.HandleFunc("GET /api/books/{tenantID}/rollup", s.rollup)
	s.mux.HandleFunc("GET /api/books/{tenantID}/members", s.listMembers)
	s.mux.HandleFunc("POST /api/books/{tenantID}/members", s.addMember)
	s.mux.HandleFunc("DELETE /api/books/{tenantID}/members/{userID}", s.removeMember)
	s.mux.HandleFunc("GET /api/books/{tenantID}/indexa-key", s.getIndexaKey)
	s.mux.HandleFunc("PUT /api/books/{tenantID}/indexa-key", s.putIndexaKey)
	s.mux.HandleFunc("DELETE /api/books/{tenantID}/indexa-key", s.deleteIndexaKey)
	return s
}

func (s *Server) Handler() http.Handler {
	return s.mux
}

func (s *Server) healthz(w http.ResponseWriter, r *http.Request) {
	status := http.StatusOK
	body := map[string]string{"status": "ok"}
	if err := s.ledger.Ping(r.Context()); err != nil {
		status = http.StatusServiceUnavailable
		body["status"] = "unavailable"
	}
	writeJSON(w, status, body)
}

func (s *Server) me(w http.ResponseWriter, r *http.Request) {
	user, ok := s.requireUser(w, r)
	if !ok {
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"id":           user.ID,
		"auth_id":      user.AuthID,
		"email":        user.Email,
		"display_name": user.DisplayName,
	})
}

func (s *Server) listBooks(w http.ResponseWriter, r *http.Request) {
	user, ok := s.requireUser(w, r)
	if !ok {
		return
	}
	books, err := s.ledger.ListBooks(r.Context(), user.ID)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"books": booksJSON(books)})
}

func (s *Server) createBook(w http.ResponseWriter, r *http.Request) {
	user, ok := s.requireUser(w, r)
	if !ok {
		return
	}
	var req struct {
		Name          string `json:"name"`
		BaseCurrency  string `json:"base_currency"`
		FiscalCountry string `json:"fiscal_country"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	currency, err := domain.ParseCurrency(req.BaseCurrency)
	if err != nil {
		writeError(w, err)
		return
	}
	country, err := domain.ParseCountry(req.FiscalCountry)
	if err != nil {
		writeError(w, err)
		return
	}
	book, err := s.ledger.CreateBook(r.Context(), user.ID, domain.Tenant{
		Name:          strings.TrimSpace(req.Name),
		BaseCurrency:  currency,
		FiscalCountry: country,
	})
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, bookJSON(book))
}

func (s *Server) getBook(w http.ResponseWriter, r *http.Request) {
	_, membership, tenant, ok := s.requireBook(w, r, false)
	if !ok {
		return
	}
	writeJSON(w, http.StatusOK, bookJSON(postgres.Book{Tenant: tenant, Role: membership.Role}))
}

func (s *Server) listAccounts(w http.ResponseWriter, r *http.Request) {
	_, _, tenant, ok := s.requireBook(w, r, false)
	if !ok {
		return
	}
	accounts, err := s.ledger.ListAccounts(r.Context(), tenant.ID)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"accounts": accountsJSON(accounts)})
}

func (s *Server) getAccount(w http.ResponseWriter, r *http.Request) {
	_, _, tenant, ok := s.requireBook(w, r, false)
	if !ok {
		return
	}
	accountID, err := domain.ParseID(r.PathValue("accountID"))
	if err != nil {
		writeError(w, err)
		return
	}
	account, err := s.ledger.AccountByID(r.Context(), tenant.ID, accountID)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, accountJSON(account))
}

func (s *Server) createAccount(w http.ResponseWriter, r *http.Request) {
	_, _, tenant, ok := s.requireBook(w, r, true)
	if !ok {
		return
	}
	var req struct {
		InstitutionID *string `json:"institution_id"`
		ParentID      *string `json:"parent_id"`
		RootType      string  `json:"root_type"`
		Name          string  `json:"name"`
		Currency      *string `json:"currency"`
		SortOrder     int     `json:"sort_order"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	account := domain.Account{
		TenantID:  tenant.ID,
		RootType:  domain.RootType(req.RootType),
		Name:      strings.TrimSpace(req.Name),
		SortOrder: req.SortOrder,
		IsActive:  true,
	}
	if req.InstitutionID != nil && *req.InstitutionID != "" {
		id, err := domain.ParseID(*req.InstitutionID)
		if err != nil {
			writeError(w, err)
			return
		}
		account.InstitutionID = &id
	}
	if req.ParentID != nil && *req.ParentID != "" {
		id, err := domain.ParseID(*req.ParentID)
		if err != nil {
			writeError(w, err)
			return
		}
		account.ParentID = &id
	}
	if req.Currency != nil && *req.Currency != "" {
		c, err := domain.ParseCurrency(*req.Currency)
		if err != nil {
			writeError(w, err)
			return
		}
		account.Currency = &c
	}
	created, err := s.ledger.CreateAccount(r.Context(), account)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, accountJSON(created))
}

func (s *Server) listJournals(w http.ResponseWriter, r *http.Request) {
	_, _, tenant, ok := s.requireBook(w, r, false)
	if !ok {
		return
	}
	filter, err := journalFilter(r)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	journals, err := s.ledger.ListJournals(r.Context(), tenant.ID, filter)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"journals": journalsJSON(journals)})
}

func (s *Server) getJournal(w http.ResponseWriter, r *http.Request) {
	_, _, tenant, ok := s.requireBook(w, r, false)
	if !ok {
		return
	}
	journalID, err := domain.ParseID(r.PathValue("journalID"))
	if err != nil {
		writeError(w, err)
		return
	}
	journal, err := s.ledger.JournalByID(r.Context(), tenant.ID, journalID)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, journalJSON(journal))
}

func (s *Server) createJournal(w http.ResponseWriter, r *http.Request) {
	_, _, tenant, ok := s.requireBook(w, r, true)
	if !ok {
		return
	}
	journal, err := decodeJournal(r, tenant)
	if err != nil {
		writeError(w, err)
		return
	}
	if err := s.validateJournalAccounts(r.Context(), journal); err != nil {
		writeError(w, err)
		return
	}
	created, err := s.ledger.InsertJournal(r.Context(), journal)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, journalJSON(created))
}

func (s *Server) postJournal(w http.ResponseWriter, r *http.Request) {
	s.transitionJournal(w, r, domain.StatusPosted)
}

func (s *Server) reconcileJournal(w http.ResponseWriter, r *http.Request) {
	s.transitionJournal(w, r, domain.StatusReconciled)
}

func (s *Server) transitionJournal(w http.ResponseWriter, r *http.Request, next domain.TxStatus) {
	_, _, tenant, ok := s.requireBook(w, r, true)
	if !ok {
		return
	}
	journalID, err := domain.ParseID(r.PathValue("journalID"))
	if err != nil {
		writeError(w, err)
		return
	}
	journal, err := s.ledger.JournalByID(r.Context(), tenant.ID, journalID)
	if err != nil {
		writeError(w, err)
		return
	}
	var updated domain.Journal
	switch next {
	case domain.StatusPosted:
		updated, err = journal.Post(tenant.BaseCurrency)
	case domain.StatusReconciled:
		updated, err = journal.Reconcile(tenant.BaseCurrency)
	}
	if err != nil {
		writeError(w, err)
		return
	}
	saved, err := s.ledger.UpdateJournalStatus(r.Context(), tenant.ID, journalID, updated.Tx.Status)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, journalJSON(saved))
}

func (s *Server) balances(w http.ResponseWriter, r *http.Request) {
	_, _, tenant, ok := s.requireBook(w, r, false)
	if !ok {
		return
	}
	balances, err := s.ledger.Balances(r.Context(), tenant.ID)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"balances": balances})
}

func (s *Server) cashflow(w http.ResponseWriter, r *http.Request) {
	_, _, tenant, ok := s.requireBook(w, r, false)
	if !ok {
		return
	}
	from, to, err := dateRange(r)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	flow, err := s.ledger.CashFlow(r.Context(), tenant.ID, from, to)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, flow)
}

func (s *Server) rollup(w http.ResponseWriter, r *http.Request) {
	_, _, tenant, ok := s.requireBook(w, r, false)
	if !ok {
		return
	}
	from, to, err := dateRange(r)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	accountID, err := domain.ParseID(r.URL.Query().Get("account_id"))
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "account_id is required"})
		return
	}
	rows, err := s.ledger.Rollup(r.Context(), tenant.ID, accountID, from, to)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"rows": rows})
}

func (s *Server) requireUser(w http.ResponseWriter, r *http.Request) (domain.User, bool) {
	token, ok := bearerToken(r.Header.Get("Authorization"))
	if !ok {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "Authorization Bearer token is required"})
		return domain.User{}, false
	}
	if s.verifier == nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "auth is not configured"})
		return domain.User{}, false
	}
	identity, err := s.verifier.Verify(r.Context(), token)
	if err != nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "invalid access token"})
		return domain.User{}, false
	}
	authID, err := domain.ParseID(identity.Subject)
	if err != nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "invalid access token"})
		return domain.User{}, false
	}
	email, err := domain.ParseEmail(identity.Email)
	if err != nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "invalid access token"})
		return domain.User{}, false
	}
	user, err := s.ledger.EnsureUser(r.Context(), authID, email, "")
	if err != nil {
		writeError(w, err)
		return domain.User{}, false
	}
	return user, true
}

func bearerToken(header string) (string, bool) {
	const prefix = "Bearer "
	if !strings.HasPrefix(header, prefix) {
		return "", false
	}
	token := strings.TrimSpace(strings.TrimPrefix(header, prefix))
	return token, token != ""
}

func (s *Server) listMembers(w http.ResponseWriter, r *http.Request) {
	_, _, tenant, ok := s.requireBook(w, r, false)
	if !ok {
		return
	}
	members, err := s.ledger.ListMembers(r.Context(), tenant.ID)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"members": members})
}

func (s *Server) addMember(w http.ResponseWriter, r *http.Request) {
	_, _, tenant, ok := s.requireManage(w, r)
	if !ok {
		return
	}
	var req struct {
		Email string `json:"email"`
		Role  string `json:"role"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	email, err := domain.ParseEmail(req.Email)
	if err != nil {
		writeError(w, err)
		return
	}
	role := domain.Role(req.Role)
	if !role.Valid() {
		writeError(w, fmt.Errorf("%w: %q", domain.ErrInvalidRole, req.Role))
		return
	}
	if _, err := s.ledger.EnsureInvitedUser(r.Context(), email); err != nil {
		writeError(w, err)
		return
	}
	member, err := s.ledger.UpsertMember(r.Context(), tenant.ID, email, role)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, member)
}

func (s *Server) removeMember(w http.ResponseWriter, r *http.Request) {
	user, membership, tenant, ok := s.requireManage(w, r)
	if !ok {
		return
	}
	userID, err := domain.ParseID(r.PathValue("userID"))
	if err != nil {
		writeError(w, err)
		return
	}
	target, err := s.ledger.Membership(r.Context(), tenant.ID, userID)
	if err != nil {
		writeError(w, err)
		return
	}
	if target.Role == domain.RoleOwner {
		owners, err := s.ledger.CountOwners(r.Context(), tenant.ID)
		if err != nil {
			writeError(w, err)
			return
		}
		if owners <= 1 {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "a book needs at least one owner"})
			return
		}
	}
	if userID == user.ID && membership.Role == domain.RoleOwner {
		owners, err := s.ledger.CountOwners(r.Context(), tenant.ID)
		if err != nil {
			writeError(w, err)
			return
		}
		if owners <= 1 {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "a book needs at least one owner"})
			return
		}
	}
	if err := s.ledger.RemoveMember(r.Context(), tenant.ID, userID); err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "removed"})
}

func (s *Server) getIndexaKey(w http.ResponseWriter, r *http.Request) {
	_, _, tenant, ok := s.requireSecrets(w, r)
	if !ok {
		return
	}
	meta, err := s.ledger.ProviderCredentialMeta(r.Context(), tenant.ID, "indexa")
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, indexaKeyJSON(meta))
}

func (s *Server) putIndexaKey(w http.ResponseWriter, r *http.Request) {
	_, _, tenant, ok := s.requireSecrets(w, r)
	if !ok {
		return
	}
	if r.URL.Query().Get("api_key") != "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "api_key must be sent in the JSON body"})
		return
	}
	var req struct {
		APIKey string `json:"api_key"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	meta, err := s.ledger.SaveProviderCredential(r.Context(), tenant.ID, "indexa", req.APIKey)
	req.APIKey = ""
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, indexaKeyJSON(meta))
}

func (s *Server) deleteIndexaKey(w http.ResponseWriter, r *http.Request) {
	_, _, tenant, ok := s.requireSecrets(w, r)
	if !ok {
		return
	}
	if err := s.ledger.DeleteProviderCredential(r.Context(), tenant.ID, "indexa"); err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "deleted"})
}

func (s *Server) requireSecrets(w http.ResponseWriter, r *http.Request) (domain.User, domain.Membership, domain.Tenant, bool) {
	user, membership, tenant, ok := s.requireBook(w, r, false)
	if !ok {
		return domain.User{}, domain.Membership{}, domain.Tenant{}, false
	}
	if err := membership.AuthorizeManageSecrets(); err != nil {
		writeError(w, err)
		return domain.User{}, domain.Membership{}, domain.Tenant{}, false
	}
	return user, membership, tenant, true
}

func indexaKeyJSON(meta postgres.ProviderCredentialMeta) map[string]any {
	body := map[string]any{
		"provider":   "indexa",
		"configured": meta.Configured,
	}
	if !meta.Configured {
		return body
	}
	body["prefix"] = meta.Prefix
	body["created_at"] = meta.CreatedAt.UTC().Format(time.RFC3339)
	if meta.RotatedAt != nil {
		body["rotated_at"] = meta.RotatedAt.UTC().Format(time.RFC3339)
	} else {
		body["rotated_at"] = nil
	}
	return body
}

func (s *Server) requireManage(w http.ResponseWriter, r *http.Request) (domain.User, domain.Membership, domain.Tenant, bool) {
	user, membership, tenant, ok := s.requireBook(w, r, false)
	if !ok {
		return domain.User{}, domain.Membership{}, domain.Tenant{}, false
	}
	if err := membership.AuthorizeManageMembers(); err != nil {
		writeError(w, err)
		return domain.User{}, domain.Membership{}, domain.Tenant{}, false
	}
	return user, membership, tenant, true
}

func (s *Server) requireBook(w http.ResponseWriter, r *http.Request, write bool) (domain.User, domain.Membership, domain.Tenant, bool) {
	user, ok := s.requireUser(w, r)
	if !ok {
		return domain.User{}, domain.Membership{}, domain.Tenant{}, false
	}
	tenantID, err := domain.ParseID(r.PathValue("tenantID"))
	if err != nil {
		writeError(w, err)
		return domain.User{}, domain.Membership{}, domain.Tenant{}, false
	}
	membership, err := s.ledger.Membership(r.Context(), tenantID, user.ID)
	if err != nil {
		writeError(w, err)
		return domain.User{}, domain.Membership{}, domain.Tenant{}, false
	}
	if write {
		err = membership.AuthorizePost()
	} else {
		err = membership.AuthorizeRead()
	}
	if err != nil {
		writeError(w, err)
		return domain.User{}, domain.Membership{}, domain.Tenant{}, false
	}
	tenant, err := s.ledger.BookByID(r.Context(), tenantID)
	if err != nil {
		writeError(w, err)
		return domain.User{}, domain.Membership{}, domain.Tenant{}, false
	}
	return user, membership, tenant, true
}

func (s *Server) validateJournalAccounts(ctx context.Context, journal domain.Journal) error {
	for i, line := range journal.Lines {
		account, err := s.ledger.AccountByID(ctx, journal.Tx.TenantID, line.AccountID)
		if err != nil {
			return fmt.Errorf("posting %d: %w", i, err)
		}
		if err := account.Account.AcceptsPosting(line); err != nil {
			return fmt.Errorf("posting %d: %w", i, err)
		}
	}
	return nil
}

func decodeJournal(r *http.Request, tenant domain.Tenant) (domain.Journal, error) {
	var req struct {
		TxDate      string  `json:"tx_date"`
		Status      string  `json:"status"`
		Description string  `json:"description"`
		ExternalRef *string `json:"external_ref"`
		Postings    []struct {
			AccountID       string  `json:"account_id"`
			AmountMinor     int64   `json:"amount_minor"`
			Currency        string  `json:"currency"`
			FxRateToBase    *string `json:"fx_rate_to_base"`
			BaseAmountMinor *int64  `json:"base_amount_minor"`
			LineOrder       int16   `json:"line_order"`
		} `json:"postings"`
	}
	if err := decodeJSON(r, &req); err != nil {
		return domain.Journal{}, err
	}
	txDate, err := parseDate(req.TxDate)
	if err != nil {
		return domain.Journal{}, err
	}
	status := domain.TxStatus(req.Status)
	if status == "" {
		status = domain.StatusPosted
	}
	journal := domain.Journal{
		Tx: domain.Transaction{
			TenantID:    tenant.ID,
			TxDate:      txDate,
			Status:      status,
			Description: strings.TrimSpace(req.Description),
			ExternalRef: req.ExternalRef,
		},
		Lines: make([]domain.Posting, 0, len(req.Postings)),
	}
	for i, line := range req.Postings {
		accountID, err := domain.ParseID(line.AccountID)
		if err != nil {
			return domain.Journal{}, fmt.Errorf("posting %d: %w", i, err)
		}
		currency, err := domain.ParseCurrency(line.Currency)
		if err != nil {
			return domain.Journal{}, fmt.Errorf("posting %d: %w", i, err)
		}
		lineOrder := line.LineOrder
		if lineOrder == 0 {
			lineOrder = int16(i + 1)
		}
		posting := domain.Posting{
			TenantID:    tenant.ID,
			AccountID:   accountID,
			AmountMinor: domain.Minor(line.AmountMinor),
			Currency:    currency,
			LineOrder:   lineOrder,
		}
		if line.FxRateToBase != nil && *line.FxRateToBase != "" {
			rate, err := domain.ParseFXRate(*line.FxRateToBase)
			if err != nil {
				return domain.Journal{}, fmt.Errorf("posting %d: %w", i, err)
			}
			posting.FxRateToBase = &rate
		}
		if line.BaseAmountMinor != nil {
			posting.BaseAmountMinor = domain.Minor(*line.BaseAmountMinor)
		} else if currency == tenant.BaseCurrency {
			posting.BaseAmountMinor = posting.AmountMinor
		} else if posting.FxRateToBase != nil {
			base, err := posting.FxRateToBase.ConvertToBase(posting.AmountMinor)
			if err != nil {
				return domain.Journal{}, fmt.Errorf("posting %d: %w", i, err)
			}
			posting.BaseAmountMinor = base
		}
		journal.Lines = append(journal.Lines, posting)
	}
	if err := journal.Validate(tenant.BaseCurrency); err != nil {
		return domain.Journal{}, err
	}
	return journal, nil
}

func journalFilter(r *http.Request) (postgres.JournalFilter, error) {
	var filter postgres.JournalFilter
	if raw := r.URL.Query().Get("from"); raw != "" {
		d, err := parseDate(raw)
		if err != nil {
			return filter, err
		}
		filter.From = &d
	}
	if raw := r.URL.Query().Get("to"); raw != "" {
		d, err := parseDate(raw)
		if err != nil {
			return filter, err
		}
		filter.To = &d
	}
	if raw := r.URL.Query().Get("status"); raw != "" {
		status := domain.TxStatus(raw)
		if !status.Valid() {
			return filter, fmt.Errorf("%w: %q", domain.ErrInvalidStatus, raw)
		}
		filter.Status = status
	}
	return filter, nil
}

func dateRange(r *http.Request) (time.Time, time.Time, error) {
	from, err := parseDate(r.URL.Query().Get("from"))
	if err != nil {
		return time.Time{}, time.Time{}, fmt.Errorf("from: %w", err)
	}
	to, err := parseDate(r.URL.Query().Get("to"))
	if err != nil {
		return time.Time{}, time.Time{}, fmt.Errorf("to: %w", err)
	}
	if to.Before(from) {
		return time.Time{}, time.Time{}, fmt.Errorf("to must be on or after from")
	}
	return from, to, nil
}

func parseDate(raw string) (time.Time, error) {
	d, err := time.Parse("2006-01-02", strings.TrimSpace(raw))
	if err != nil {
		return time.Time{}, fmt.Errorf("date must be YYYY-MM-DD")
	}
	return d, nil
}

func decodeJSON(r *http.Request, dest any) error {
	defer r.Body.Close()
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	if err := dec.Decode(dest); err != nil {
		return fmt.Errorf("invalid json: %w", err)
	}
	return nil
}

func writeJSON(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(body)
}

func writeError(w http.ResponseWriter, err error) {
	status := http.StatusInternalServerError
	switch {
	case errors.Is(err, domain.ErrNotFound):
		status = http.StatusNotFound
	case errors.Is(err, domain.ErrAccessDenied):
		status = http.StatusForbidden
	case errors.Is(err, domain.ErrConflict):
		status = http.StatusConflict
	case errors.Is(err, domain.ErrSecretsUnavailable):
		status = http.StatusServiceUnavailable
	case errors.Is(err, domain.ErrInvalidID),
		errors.Is(err, domain.ErrInvalidCurrency),
		errors.Is(err, domain.ErrInvalidCountry),
		errors.Is(err, domain.ErrInvalidEmail),
		errors.Is(err, domain.ErrInvalidName),
		errors.Is(err, domain.ErrInvalidRootType),
		errors.Is(err, domain.ErrInvalidStatus),
		errors.Is(err, domain.ErrInvalidRole),
		errors.Is(err, domain.ErrInvalidFXRate),
		errors.Is(err, domain.ErrZeroAmount),
		errors.Is(err, domain.ErrOverflow),
		errors.Is(err, domain.ErrUnbalanced),
		errors.Is(err, domain.ErrTooFewPostings),
		errors.Is(err, domain.ErrTenantMismatch),
		errors.Is(err, domain.ErrInactiveAccount),
		errors.Is(err, domain.ErrInstitutionRule),
		errors.Is(err, domain.ErrCurrencyMismatch),
		errors.Is(err, domain.ErrInvalidTransition),
		errors.Is(err, domain.ErrReconciled),
		errors.Is(err, domain.ErrRejected),
		errors.Is(err, domain.ErrInvalidSecret):
		status = http.StatusBadRequest
	default:
		if strings.Contains(err.Error(), "date must be") || strings.Contains(err.Error(), "invalid json") {
			status = http.StatusBadRequest
		}
	}
	msg := err.Error()
	if status == http.StatusInternalServerError {
		msg = "internal error"
	}
	writeJSON(w, status, map[string]string{"error": msg})
}

func booksJSON(books []postgres.Book) []map[string]any {
	out := make([]map[string]any, 0, len(books))
	for _, b := range books {
		out = append(out, bookJSON(b))
	}
	return out
}

func bookJSON(b postgres.Book) map[string]any {
	return map[string]any{
		"id":             b.ID,
		"name":           b.Name,
		"base_currency":  b.BaseCurrency,
		"fiscal_country": b.FiscalCountry,
		"role":           b.Role,
	}
}

func accountsJSON(accounts []postgres.AccountRow) []map[string]any {
	out := make([]map[string]any, 0, len(accounts))
	for _, a := range accounts {
		out = append(out, accountJSON(a))
	}
	return out
}

func accountJSON(a postgres.AccountRow) map[string]any {
	return map[string]any{
		"id":             a.ID,
		"tenant_id":      a.TenantID,
		"institution_id": a.InstitutionID,
		"parent_id":      a.ParentID,
		"root_type":      a.RootType,
		"name":           a.Name,
		"currency":       a.Currency,
		"sort_order":     a.SortOrder,
		"is_active":      a.IsActive,
		"depth":          a.Depth,
	}
}

func journalsJSON(journals []domain.Journal) []map[string]any {
	out := make([]map[string]any, 0, len(journals))
	for _, j := range journals {
		out = append(out, journalJSON(j))
	}
	return out
}

func journalJSON(j domain.Journal) map[string]any {
	lines := make([]map[string]any, 0, len(j.Lines))
	for _, p := range j.Lines {
		var fx any
		if p.FxRateToBase != nil {
			fx = p.FxRateToBase.String()
		}
		lines = append(lines, map[string]any{
			"id":                p.ID,
			"account_id":        p.AccountID,
			"amount_minor":      p.AmountMinor,
			"currency":          p.Currency,
			"fx_rate_to_base":   fx,
			"base_amount_minor": p.BaseAmountMinor,
			"line_order":        p.LineOrder,
		})
	}
	return map[string]any{
		"id":                j.Tx.ID,
		"tenant_id":         j.Tx.TenantID,
		"tx_date":           j.Tx.TxDate.Format("2006-01-02"),
		"booked_at":         j.Tx.BookedAt.UTC().Format(time.RFC3339),
		"status":            j.Tx.Status,
		"description":       j.Tx.Description,
		"external_ref":      j.Tx.ExternalRef,
		"reversal_of_tx_id": j.Tx.ReversalOfTxID,
		"postings":          lines,
	}
}
