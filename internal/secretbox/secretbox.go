package secretbox

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"encoding/base64"
	"fmt"
	"os"
	"strings"
)

const (
	keySize   = 32
	nonceSize = 12
	// MasterKeyEnv is the server-only environment variable that holds the
	// AES-256 master key. It must not be SUPABASE_SECRET_KEY or DATABASE_URL.
	MasterKeyEnv = "LEDGER_MASTER_KEY"
)

// Box encrypts third-party secrets with AES-256-GCM.
type Box struct {
	gcm cipher.AEAD
}

// ParseMasterKey accepts a standard-base64 32-byte key.
func ParseMasterKey(raw string) (Box, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return Box{}, fmt.Errorf("%s is required", MasterKeyEnv)
	}
	key, err := base64.StdEncoding.DecodeString(raw)
	if err != nil {
		return Box{}, fmt.Errorf("%s must be standard base64", MasterKeyEnv)
	}
	if len(key) != keySize {
		return Box{}, fmt.Errorf("%s must decode to %d bytes", MasterKeyEnv, keySize)
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return Box{}, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return Box{}, err
	}
	return Box{gcm: gcm}, nil
}

// FromEnv loads LEDGER_MASTER_KEY from the server environment.
func FromEnv() (Box, error) {
	return ParseMasterKey(os.Getenv(MasterKeyEnv))
}

// Seal encrypts plaintext and binds it to aad so a ciphertext cannot be opened for another book.
func (b Box) Seal(plain, aad []byte) (nonce, ciphertext []byte, err error) {
	if b.gcm == nil {
		return nil, nil, fmt.Errorf("%s is required", MasterKeyEnv)
	}
	nonce = make([]byte, nonceSize)
	if _, err := rand.Read(nonce); err != nil {
		return nil, nil, err
	}
	ciphertext = b.gcm.Seal(nil, nonce, plain, aad)
	return nonce, ciphertext, nil
}

// Open decrypts a ciphertext produced by Seal.
func (b Box) Open(nonce, ciphertext, aad []byte) ([]byte, error) {
	if b.gcm == nil {
		return nil, fmt.Errorf("%s is required", MasterKeyEnv)
	}
	if len(nonce) != nonceSize {
		return nil, fmt.Errorf("invalid nonce")
	}
	plain, err := b.gcm.Open(nil, nonce, ciphertext, aad)
	if err != nil {
		return nil, fmt.Errorf("decrypt secret: %w", err)
	}
	return plain, nil
}

// AAD binds a ciphertext to one book and one provider.
func AAD(tenantID, provider string) []byte {
	return []byte(tenantID + ":" + provider)
}
