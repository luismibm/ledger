-- Double-entry ledger schema (PostgreSQL).
-- A tenant is one book. Every child row carries tenant_id.
-- Sign convention: debit positive, credit negative.

BEGIN;

DROP SCHEMA IF EXISTS public CASCADE;
CREATE SCHEMA public;
GRANT ALL ON SCHEMA public TO CURRENT_USER;

CREATE TABLE tenants (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name            TEXT NOT NULL,
    base_currency   CHAR(3) NOT NULL,
    fiscal_country  CHAR(2) NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT tenants_name_chk CHECK (name <> ''),
    CONSTRAINT tenants_base_currency_iso CHECK (base_currency ~ '^[A-Z]{3}$'),
    CONSTRAINT tenants_fiscal_country_iso CHECK (fiscal_country ~ '^[A-Z]{2}$')
);

-- People who can open one or more books. Auth credentials stay outside this table.
CREATE TABLE users (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    auth_id       UUID,
    email         TEXT NOT NULL,
    display_name  TEXT NOT NULL,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT users_email_normalized CHECK (email = lower(email) AND position('@' IN email) > 1),
    CONSTRAINT users_display_name_chk CHECK (display_name <> ''),
    CONSTRAINT users_email_uid UNIQUE (email),
    CONSTRAINT users_auth_id_uid UNIQUE (auth_id)
);

-- A user may belong to several books: personal, partner, or shared household.
CREATE TABLE tenant_memberships (
    tenant_id   UUID NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
    user_id     UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    role        TEXT NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, user_id),
    CONSTRAINT tenant_memberships_role_chk CHECK (role IN ('owner', 'member', 'viewer'))
);

CREATE INDEX tenant_memberships_user_idx ON tenant_memberships (user_id);

CREATE TABLE institutions (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id     UUID NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
    name          TEXT NOT NULL,
    type          TEXT NOT NULL,
    country_code  CHAR(2),
    CONSTRAINT institutions_type_chk CHECK (type IN ('bank', 'broker', 'wallet', 'virtual')),
    CONSTRAINT institutions_country_iso CHECK (country_code IS NULL OR country_code ~ '^[A-Z]{2}$'),
    CONSTRAINT institutions_tenant_id_uid UNIQUE (tenant_id, id),
    CONSTRAINT institutions_tenant_name_uid UNIQUE (tenant_id, name)
);

CREATE TABLE accounts (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
    institution_id  UUID,
    parent_id       UUID,
    root_type       TEXT NOT NULL,
    name            TEXT NOT NULL,
    currency        CHAR(3),
    sort_order      INT NOT NULL DEFAULT 0,
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    CONSTRAINT accounts_root_type_chk CHECK (root_type IN ('asset', 'liability', 'equity', 'income', 'expense')),
    CONSTRAINT accounts_currency_iso CHECK (currency IS NULL OR currency ~ '^[A-Z]{3}$'),
    CONSTRAINT accounts_institution_by_root CHECK (
        (root_type IN ('income', 'expense', 'equity') AND institution_id IS NULL)
        OR (root_type IN ('asset', 'liability'))
    ),
    CONSTRAINT accounts_tenant_id_uid UNIQUE (tenant_id, id),
    CONSTRAINT accounts_institution_fk
        FOREIGN KEY (tenant_id, institution_id)
        REFERENCES institutions (tenant_id, id)
        DEFERRABLE INITIALLY IMMEDIATE,
    CONSTRAINT accounts_parent_fk
        FOREIGN KEY (tenant_id, parent_id)
        REFERENCES accounts (tenant_id, id)
        DEFERRABLE INITIALLY IMMEDIATE
);

CREATE INDEX accounts_tenant_parent_idx ON accounts (tenant_id, parent_id);
CREATE INDEX accounts_tenant_root_sort_idx ON accounts (tenant_id, root_type, sort_order);

CREATE TABLE account_closure (
    tenant_id      UUID NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
    ancestor_id    UUID NOT NULL,
    descendant_id  UUID NOT NULL,
    depth          INT NOT NULL,
    PRIMARY KEY (tenant_id, ancestor_id, descendant_id),
    CONSTRAINT account_closure_depth_chk CHECK (depth >= 0),
    CONSTRAINT account_closure_ancestor_fk
        FOREIGN KEY (tenant_id, ancestor_id)
        REFERENCES accounts (tenant_id, id)
        ON DELETE CASCADE,
    CONSTRAINT account_closure_descendant_fk
        FOREIGN KEY (tenant_id, descendant_id)
        REFERENCES accounts (tenant_id, id)
        ON DELETE CASCADE
);

CREATE INDEX account_closure_descendant_idx
    ON account_closure (tenant_id, descendant_id);
CREATE INDEX account_closure_ancestor_depth_idx
    ON account_closure (tenant_id, ancestor_id, depth);

CREATE TABLE transactions (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id          UUID NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
    tx_date            DATE NOT NULL,
    booked_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    status             TEXT NOT NULL,
    description        TEXT NOT NULL,
    external_ref       TEXT,
    reversal_of_tx_id  UUID,
    CONSTRAINT transactions_status_chk CHECK (status IN ('pending', 'posted', 'reconciled')),
    CONSTRAINT transactions_tenant_id_uid UNIQUE (tenant_id, id),
    CONSTRAINT transactions_reversal_fk
        FOREIGN KEY (tenant_id, reversal_of_tx_id)
        REFERENCES transactions (tenant_id, id)
        DEFERRABLE INITIALLY IMMEDIATE
);

CREATE UNIQUE INDEX transactions_tenant_external_ref_uidx
    ON transactions (tenant_id, external_ref)
    WHERE external_ref IS NOT NULL;

CREATE INDEX transactions_tenant_tx_date_idx
    ON transactions (tenant_id, tx_date);
CREATE INDEX transactions_tenant_tx_date_id_idx
    ON transactions (tenant_id, tx_date, id);

CREATE TABLE postings (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id          UUID NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
    transaction_id     UUID NOT NULL,
    account_id         UUID NOT NULL,
    amount_minor       BIGINT NOT NULL,
    currency           CHAR(3) NOT NULL,
    fx_rate_to_base    NUMERIC(18, 8),
    base_amount_minor  BIGINT NOT NULL,
    line_order         SMALLINT NOT NULL,
    CONSTRAINT postings_amount_nonzero CHECK (amount_minor <> 0),
    CONSTRAINT postings_base_amount_nonzero CHECK (base_amount_minor <> 0),
    CONSTRAINT postings_currency_iso CHECK (currency ~ '^[A-Z]{3}$'),
    CONSTRAINT postings_line_order_chk CHECK (line_order >= 0),
    CONSTRAINT postings_tenant_id_uid UNIQUE (tenant_id, id),
    CONSTRAINT postings_tx_line_uid UNIQUE (tenant_id, transaction_id, line_order),
    CONSTRAINT postings_transaction_fk
        FOREIGN KEY (tenant_id, transaction_id)
        REFERENCES transactions (tenant_id, id)
        ON DELETE CASCADE,
    CONSTRAINT postings_account_fk
        FOREIGN KEY (tenant_id, account_id)
        REFERENCES accounts (tenant_id, id)
);

CREATE INDEX postings_tenant_account_idx
    ON postings (tenant_id, account_id);
CREATE INDEX postings_tenant_transaction_idx
    ON postings (tenant_id, transaction_id);
CREATE INDEX postings_tenant_account_tx_idx
    ON postings (tenant_id, account_id, transaction_id);

-- Applied versions of additive migrations. Production uses `ledger upgrade`,
-- which never runs the DROP SCHEMA at the top of this file.
CREATE TABLE schema_migrations (
    version     TEXT PRIMARY KEY,
    applied_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Encrypted third-party secrets that belong to a book. The plaintext never
-- lives in this table. Isolation is tenant_id, matching every other child row.
CREATE TABLE provider_credentials (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id    UUID NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
    provider     TEXT NOT NULL,
    key_prefix   TEXT NOT NULL,
    ciphertext   BYTEA NOT NULL,
    nonce        BYTEA NOT NULL,
    key_version  SMALLINT NOT NULL DEFAULT 1,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    rotated_at   TIMESTAMPTZ,
    CONSTRAINT provider_credentials_provider_chk CHECK (provider IN ('indexa')),
    CONSTRAINT provider_credentials_prefix_chk CHECK (char_length(key_prefix) BETWEEN 1 AND 8),
    CONSTRAINT provider_credentials_ciphertext_chk CHECK (octet_length(ciphertext) > 16),
    CONSTRAINT provider_credentials_nonce_chk CHECK (octet_length(nonce) = 12),
    CONSTRAINT provider_credentials_key_version_chk CHECK (key_version >= 1),
    CONSTRAINT provider_credentials_tenant_id_uid UNIQUE (tenant_id, id),
    CONSTRAINT provider_credentials_tenant_provider_uid UNIQUE (tenant_id, provider)
);

CREATE INDEX provider_credentials_tenant_idx
    ON provider_credentials (tenant_id);

INSERT INTO schema_migrations (version) VALUES ('001_provider_credentials');

-- ---------------------------------------------------------------------------
-- Hierarchy: parent integrity + closure table maintenance
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION accounts_before_write()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
    parent_root TEXT;
BEGIN
    IF NEW.parent_id IS NOT NULL THEN
        SELECT root_type
          INTO parent_root
          FROM accounts
         WHERE tenant_id = NEW.tenant_id
           AND id = NEW.parent_id;

        IF parent_root IS NULL THEN
            RAISE EXCEPTION 'parent account % not found in tenant %', NEW.parent_id, NEW.tenant_id;
        END IF;

        IF parent_root <> NEW.root_type THEN
            RAISE EXCEPTION 'account root_type % must match parent root_type %', NEW.root_type, parent_root;
        END IF;

        IF TG_OP = 'UPDATE' AND NEW.parent_id IS DISTINCT FROM OLD.parent_id THEN
            IF EXISTS (
                SELECT 1
                  FROM account_closure
                 WHERE tenant_id = NEW.tenant_id
                   AND ancestor_id = NEW.id
                   AND descendant_id = NEW.parent_id
            ) THEN
                RAISE EXCEPTION 'account move would create a cycle';
            END IF;
        END IF;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        IF NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
           OR NEW.root_type IS DISTINCT FROM OLD.root_type THEN
            RAISE EXCEPTION 'tenant_id and root_type are immutable';
        END IF;
        IF NEW.parent_id IS DISTINCT FROM OLD.parent_id THEN
            RAISE EXCEPTION 'moving accounts is not supported; create a new account instead';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER accounts_before_write_trg
BEFORE INSERT OR UPDATE ON accounts
FOR EACH ROW
EXECUTE FUNCTION accounts_before_write();

CREATE OR REPLACE FUNCTION accounts_closure_insert()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    INSERT INTO account_closure (tenant_id, ancestor_id, descendant_id, depth)
    VALUES (NEW.tenant_id, NEW.id, NEW.id, 0);

    IF NEW.parent_id IS NOT NULL THEN
        INSERT INTO account_closure (tenant_id, ancestor_id, descendant_id, depth)
        SELECT NEW.tenant_id, c.ancestor_id, NEW.id, c.depth + 1
          FROM account_closure c
         WHERE c.tenant_id = NEW.tenant_id
           AND c.descendant_id = NEW.parent_id;
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER accounts_closure_insert_trg
AFTER INSERT ON accounts
FOR EACH ROW
EXECUTE FUNCTION accounts_closure_insert();

-- ---------------------------------------------------------------------------
-- FX snapshot rules
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION postings_before_write()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
    base_ccy CHAR(3);
    acct_currency CHAR(3);
    acct_active BOOLEAN;
    tx_status TEXT;
BEGIN
    SELECT t.base_currency
      INTO base_ccy
      FROM tenants t
     WHERE t.id = NEW.tenant_id;

    IF base_ccy IS NULL THEN
        RAISE EXCEPTION 'tenant % not found', NEW.tenant_id;
    END IF;

    IF TG_OP = 'UPDATE' AND NEW.tenant_id IS DISTINCT FROM OLD.tenant_id THEN
        RAISE EXCEPTION 'tenant_id is immutable';
    END IF;

    SELECT a.currency, a.is_active
      INTO acct_currency, acct_active
      FROM accounts a
     WHERE a.tenant_id = NEW.tenant_id
       AND a.id = NEW.account_id;

    IF acct_active IS NULL THEN
        RAISE EXCEPTION 'account % not found in tenant %', NEW.account_id, NEW.tenant_id;
    END IF;

    IF NOT acct_active THEN
        RAISE EXCEPTION 'cannot post to inactive account %', NEW.account_id;
    END IF;

    IF acct_currency IS NOT NULL AND acct_currency <> NEW.currency THEN
        RAISE EXCEPTION 'posting currency % does not match account currency %', NEW.currency, acct_currency;
    END IF;

    SELECT status
      INTO tx_status
      FROM transactions
     WHERE tenant_id = NEW.tenant_id
       AND id = NEW.transaction_id;

    IF tx_status = 'reconciled'
       AND COALESCE(current_setting('ledger.bypass_immutability', true), 'off') <> 'on' THEN
        RAISE EXCEPTION 'reconciled transaction % is immutable', NEW.transaction_id;
    END IF;

    IF NEW.currency = base_ccy THEN
        IF NEW.fx_rate_to_base IS NOT NULL THEN
            RAISE EXCEPTION 'fx_rate_to_base must be null when currency equals tenant base currency';
        END IF;
        IF NEW.base_amount_minor <> NEW.amount_minor THEN
            RAISE EXCEPTION 'base_amount_minor must equal amount_minor in base currency';
        END IF;
    ELSE
        IF NEW.fx_rate_to_base IS NULL OR NEW.fx_rate_to_base <= 0 THEN
            RAISE EXCEPTION 'fx_rate_to_base is required and must be > 0 when currency differs from base';
        END IF;
        IF NEW.base_amount_minor <> ROUND(NEW.amount_minor * NEW.fx_rate_to_base) THEN
            RAISE EXCEPTION 'base_amount_minor must equal ROUND(amount_minor * fx_rate_to_base)';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER postings_before_write_trg
BEFORE INSERT OR UPDATE ON postings
FOR EACH ROW
EXECUTE FUNCTION postings_before_write();

-- ---------------------------------------------------------------------------
-- Reconciled immutability
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION transactions_protect_reconciled()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    IF COALESCE(current_setting('ledger.bypass_immutability', true), 'off') = 'on' THEN
        IF TG_OP = 'DELETE' THEN
            RETURN OLD;
        END IF;
        RETURN NEW;
    END IF;

    IF TG_OP = 'DELETE' THEN
        IF OLD.status = 'reconciled' THEN
            RAISE EXCEPTION 'reconciled transaction % is immutable', OLD.id;
        END IF;
        RETURN OLD;
    END IF;

    IF NEW.tenant_id IS DISTINCT FROM OLD.tenant_id THEN
        RAISE EXCEPTION 'tenant_id is immutable';
    END IF;

    IF OLD.status = 'reconciled' THEN
        RAISE EXCEPTION 'reconciled transaction % is immutable', OLD.id;
    END IF;

    IF NEW.status = 'pending' AND OLD.status IN ('posted', 'reconciled') THEN
        RAISE EXCEPTION 'cannot move transaction % back to pending', OLD.id;
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER transactions_protect_reconciled_trg
BEFORE UPDATE OR DELETE ON transactions
FOR EACH ROW
EXECUTE FUNCTION transactions_protect_reconciled();

CREATE OR REPLACE FUNCTION postings_protect_reconciled()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
    tx_status TEXT;
    tx_id UUID;
    tenant UUID;
BEGIN
    IF TG_OP = 'DELETE' THEN
        tx_id := OLD.transaction_id;
        tenant := OLD.tenant_id;
    ELSE
        tx_id := NEW.transaction_id;
        tenant := NEW.tenant_id;
    END IF;

    SELECT status
      INTO tx_status
      FROM transactions
     WHERE tenant_id = tenant
       AND id = tx_id;

    IF tx_status = 'reconciled'
       AND COALESCE(current_setting('ledger.bypass_immutability', true), 'off') <> 'on' THEN
        RAISE EXCEPTION 'reconciled transaction % is immutable', tx_id;
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER postings_protect_reconciled_trg
BEFORE UPDATE OR DELETE ON postings
FOR EACH ROW
EXECUTE FUNCTION postings_protect_reconciled();

-- ---------------------------------------------------------------------------
-- Double-entry: SUM(amount_minor) = 0 per currency; SUM(base_amount_minor) = 0
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION assert_transaction_balanced(p_tenant_id UUID, p_transaction_id UUID)
RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
    tx_status TEXT;
    posting_count INT;
    unbalanced_ccy TEXT;
    base_sum BIGINT;
BEGIN
    SELECT status
      INTO tx_status
      FROM transactions
     WHERE tenant_id = p_tenant_id
       AND id = p_transaction_id;

    IF NOT FOUND THEN
        RETURN;
    END IF;

    SELECT COUNT(*)
      INTO posting_count
      FROM postings
     WHERE tenant_id = p_tenant_id
       AND transaction_id = p_transaction_id;

    IF tx_status IN ('posted', 'reconciled') AND posting_count < 2 THEN
        RAISE EXCEPTION 'posted transaction % must have at least two postings', p_transaction_id;
    END IF;

    IF posting_count = 0 THEN
        RETURN;
    END IF;

    SELECT currency
      INTO unbalanced_ccy
      FROM postings
     WHERE tenant_id = p_tenant_id
       AND transaction_id = p_transaction_id
     GROUP BY currency
    HAVING SUM(amount_minor) <> 0
     LIMIT 1;

    IF unbalanced_ccy IS NOT NULL THEN
        RAISE EXCEPTION 'transaction % is unbalanced in currency %', p_transaction_id, unbalanced_ccy;
    END IF;

    SELECT COALESCE(SUM(base_amount_minor), 0)
      INTO base_sum
      FROM postings
     WHERE tenant_id = p_tenant_id
       AND transaction_id = p_transaction_id;

    IF base_sum <> 0 THEN
        RAISE EXCEPTION 'transaction % is unbalanced in base currency (sum=%)', p_transaction_id, base_sum;
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION postings_balance_trg_fn()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        PERFORM assert_transaction_balanced(OLD.tenant_id, OLD.transaction_id);
        RETURN OLD;
    END IF;

    PERFORM assert_transaction_balanced(NEW.tenant_id, NEW.transaction_id);

    IF TG_OP = 'UPDATE' AND (
        OLD.transaction_id IS DISTINCT FROM NEW.transaction_id
        OR OLD.tenant_id IS DISTINCT FROM NEW.tenant_id
    ) THEN
        PERFORM assert_transaction_balanced(OLD.tenant_id, OLD.transaction_id);
    END IF;

    RETURN NEW;
END;
$$;

CREATE CONSTRAINT TRIGGER postings_balance_trg
AFTER INSERT OR UPDATE OR DELETE ON postings
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION postings_balance_trg_fn();

CREATE OR REPLACE FUNCTION transactions_balance_trg_fn()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    PERFORM assert_transaction_balanced(NEW.tenant_id, NEW.id);
    RETURN NEW;
END;
$$;

CREATE CONSTRAINT TRIGGER transactions_balance_trg
AFTER INSERT OR UPDATE ON transactions
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION transactions_balance_trg_fn();

-- Posted and reconciled postings, with account classification for reports.
CREATE OR REPLACE VIEW v_posted_postings
WITH (security_invoker = true) AS
SELECT
    p.id AS posting_id,
    p.tenant_id,
    p.transaction_id,
    p.account_id,
    p.amount_minor,
    p.currency,
    p.fx_rate_to_base,
    p.base_amount_minor,
    p.line_order,
    t.tx_date,
    t.status,
    t.description,
    a.root_type,
    a.name AS account_name,
    a.parent_id,
    a.institution_id,
    a.sort_order
  FROM postings p
  JOIN transactions t
    ON t.tenant_id = p.tenant_id
   AND t.id = p.transaction_id
  JOIN accounts a
    ON a.tenant_id = p.tenant_id
   AND a.id = p.account_id
 WHERE t.status IN ('posted', 'reconciled');

-- The Go API owns the book. Data API roles stay out of these tables.
ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE institutions ENABLE ROW LEVEL SECURITY;
ALTER TABLE accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE account_closure ENABLE ROW LEVEL SECURITY;
ALTER TABLE transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE postings ENABLE ROW LEVEL SECURITY;
ALTER TABLE schema_migrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE provider_credentials ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON SCHEMA public FROM PUBLIC;
        GRANT USAGE ON SCHEMA public TO CURRENT_USER;
        REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
        REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM anon, authenticated;
        ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
        ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon, authenticated;
    END IF;
END
$$;

COMMIT;
