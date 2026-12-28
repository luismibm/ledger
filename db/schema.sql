-- Double-entry personal finance schema (PostgreSQL).
-- One database is one book.
-- Sign convention: debit positive, credit negative.

BEGIN;

DROP SCHEMA IF EXISTS public CASCADE;
CREATE SCHEMA public;
GRANT ALL ON SCHEMA public TO CURRENT_USER;
GRANT ALL ON SCHEMA public TO public;

-- Single-row book metadata. The database itself is the book.
CREATE TABLE book (
    id              SMALLINT PRIMARY KEY DEFAULT 1,
    name            TEXT NOT NULL,
    base_currency   CHAR(3) NOT NULL,
    fiscal_country  CHAR(2) NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT book_singleton CHECK (id = 1),
    CONSTRAINT book_name_chk CHECK (name <> ''),
    CONSTRAINT book_base_currency_iso CHECK (base_currency ~ '^[A-Z]{3}$'),
    CONSTRAINT book_fiscal_country_iso CHECK (fiscal_country ~ '^[A-Z]{2}$')
);

CREATE TABLE institutions (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name          TEXT NOT NULL,
    type          TEXT NOT NULL,
    country_code  CHAR(2),
    CONSTRAINT institutions_type_chk CHECK (type IN ('bank', 'broker', 'wallet', 'virtual')),
    CONSTRAINT institutions_country_iso CHECK (country_code IS NULL OR country_code ~ '^[A-Z]{2}$'),
    CONSTRAINT institutions_name_uid UNIQUE (name)
);

CREATE TABLE accounts (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id  UUID REFERENCES institutions (id),
    parent_id       UUID REFERENCES accounts (id),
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
    )
);

CREATE INDEX accounts_parent_idx ON accounts (parent_id);
CREATE INDEX accounts_root_sort_idx ON accounts (root_type, sort_order);

CREATE TABLE account_closure (
    ancestor_id    UUID NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
    descendant_id  UUID NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
    depth          INT NOT NULL,
    PRIMARY KEY (ancestor_id, descendant_id),
    CONSTRAINT account_closure_depth_chk CHECK (depth >= 0)
);

CREATE INDEX account_closure_descendant_idx
    ON account_closure (descendant_id);
CREATE INDEX account_closure_ancestor_depth_idx
    ON account_closure (ancestor_id, depth);

CREATE TABLE transactions (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tx_date            DATE NOT NULL,
    booked_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    status             TEXT NOT NULL,
    description        TEXT NOT NULL,
    external_ref       TEXT,
    reversal_of_tx_id  UUID REFERENCES transactions (id),
    CONSTRAINT transactions_status_chk CHECK (status IN ('pending', 'posted', 'reconciled'))
);

CREATE UNIQUE INDEX transactions_external_ref_uidx
    ON transactions (external_ref)
    WHERE external_ref IS NOT NULL;

CREATE INDEX transactions_tx_date_idx
    ON transactions (tx_date);
CREATE INDEX transactions_tx_date_id_idx
    ON transactions (tx_date, id);

CREATE TABLE postings (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    transaction_id     UUID NOT NULL REFERENCES transactions (id) ON DELETE CASCADE,
    account_id         UUID NOT NULL REFERENCES accounts (id),
    amount_minor       BIGINT NOT NULL,
    currency           CHAR(3) NOT NULL,
    fx_rate_to_base    NUMERIC(18, 8),
    base_amount_minor  BIGINT NOT NULL,
    line_order         SMALLINT NOT NULL,
    CONSTRAINT postings_amount_nonzero CHECK (amount_minor <> 0),
    CONSTRAINT postings_base_amount_nonzero CHECK (base_amount_minor <> 0),
    CONSTRAINT postings_currency_iso CHECK (currency ~ '^[A-Z]{3}$'),
    CONSTRAINT postings_line_order_chk CHECK (line_order >= 0),
    CONSTRAINT postings_tx_line_uid UNIQUE (transaction_id, line_order)
);

CREATE INDEX postings_account_idx
    ON postings (account_id);
CREATE INDEX postings_transaction_idx
    ON postings (transaction_id);
CREATE INDEX postings_account_tx_idx
    ON postings (account_id, transaction_id);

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
         WHERE id = NEW.parent_id;

        IF parent_root IS NULL THEN
            RAISE EXCEPTION 'parent account % not found', NEW.parent_id;
        END IF;

        IF parent_root <> NEW.root_type THEN
            RAISE EXCEPTION 'account root_type % must match parent root_type %', NEW.root_type, parent_root;
        END IF;

        IF TG_OP = 'UPDATE' AND NEW.parent_id IS DISTINCT FROM OLD.parent_id THEN
            IF EXISTS (
                SELECT 1
                  FROM account_closure
                 WHERE ancestor_id = NEW.id
                   AND descendant_id = NEW.parent_id
            ) THEN
                RAISE EXCEPTION 'account move would create a cycle';
            END IF;
        END IF;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        IF NEW.root_type IS DISTINCT FROM OLD.root_type THEN
            RAISE EXCEPTION 'root_type is immutable';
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
    INSERT INTO account_closure (ancestor_id, descendant_id, depth)
    VALUES (NEW.id, NEW.id, 0);

    IF NEW.parent_id IS NOT NULL THEN
        INSERT INTO account_closure (ancestor_id, descendant_id, depth)
        SELECT c.ancestor_id, NEW.id, c.depth + 1
          FROM account_closure c
         WHERE c.descendant_id = NEW.parent_id;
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
    SELECT b.base_currency
      INTO base_ccy
      FROM book b
     WHERE b.id = 1;

    IF base_ccy IS NULL THEN
        RAISE EXCEPTION 'book is not configured';
    END IF;

    SELECT a.currency, a.is_active
      INTO acct_currency, acct_active
      FROM accounts a
     WHERE a.id = NEW.account_id;

    IF acct_active IS NULL THEN
        RAISE EXCEPTION 'account % not found', NEW.account_id;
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
     WHERE id = NEW.transaction_id;

    IF tx_status = 'reconciled'
       AND COALESCE(current_setting('fin.bypass_immutability', true), 'off') <> 'on' THEN
        RAISE EXCEPTION 'reconciled transaction % is immutable', NEW.transaction_id;
    END IF;

    IF NEW.currency = base_ccy THEN
        IF NEW.fx_rate_to_base IS NOT NULL THEN
            RAISE EXCEPTION 'fx_rate_to_base must be null when currency equals book base currency';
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
    IF COALESCE(current_setting('fin.bypass_immutability', true), 'off') = 'on' THEN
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
BEGIN
    IF TG_OP = 'DELETE' THEN
        tx_id := OLD.transaction_id;
    ELSE
        tx_id := NEW.transaction_id;
    END IF;

    SELECT status
      INTO tx_status
      FROM transactions
     WHERE id = tx_id;

    IF tx_status = 'reconciled'
       AND COALESCE(current_setting('fin.bypass_immutability', true), 'off') <> 'on' THEN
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

CREATE OR REPLACE FUNCTION assert_transaction_balanced(p_transaction_id UUID)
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
     WHERE id = p_transaction_id;

    IF NOT FOUND THEN
        RETURN;
    END IF;

    SELECT COUNT(*)
      INTO posting_count
      FROM postings
     WHERE transaction_id = p_transaction_id;

    IF tx_status IN ('posted', 'reconciled') AND posting_count < 2 THEN
        RAISE EXCEPTION 'posted transaction % must have at least two postings', p_transaction_id;
    END IF;

    IF posting_count = 0 THEN
        RETURN;
    END IF;

    SELECT currency
      INTO unbalanced_ccy
      FROM postings
     WHERE transaction_id = p_transaction_id
     GROUP BY currency
    HAVING SUM(amount_minor) <> 0
     LIMIT 1;

    IF unbalanced_ccy IS NOT NULL THEN
        RAISE EXCEPTION 'transaction % is unbalanced in currency %', p_transaction_id, unbalanced_ccy;
    END IF;

    SELECT COALESCE(SUM(base_amount_minor), 0)
      INTO base_sum
      FROM postings
     WHERE transaction_id = p_transaction_id;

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
        PERFORM assert_transaction_balanced(OLD.transaction_id);
        RETURN OLD;
    END IF;

    PERFORM assert_transaction_balanced(NEW.transaction_id);

    IF TG_OP = 'UPDATE' AND OLD.transaction_id IS DISTINCT FROM NEW.transaction_id THEN
        PERFORM assert_transaction_balanced(OLD.transaction_id);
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
    PERFORM assert_transaction_balanced(NEW.id);
    RETURN NEW;
END;
$$;

CREATE CONSTRAINT TRIGGER transactions_balance_trg
AFTER INSERT OR UPDATE ON transactions
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION transactions_balance_trg_fn();

COMMIT;
