-- Additive production migration. Does not drop schema or wipe book data.
-- Stores encrypted third-party provider secrets on the book (tenant), never on users.

BEGIN;

CREATE TABLE IF NOT EXISTS schema_migrations (
    version     TEXT PRIMARY KEY,
    applied_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS provider_credentials (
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

CREATE INDEX IF NOT EXISTS provider_credentials_tenant_idx
    ON provider_credentials (tenant_id);

ALTER TABLE provider_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE schema_migrations ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON TABLE provider_credentials FROM anon, authenticated;
        REVOKE ALL ON TABLE schema_migrations FROM anon, authenticated;
    END IF;
END
$$;

INSERT INTO schema_migrations (version)
VALUES ('001_provider_credentials')
ON CONFLICT (version) DO NOTHING;

COMMIT;
