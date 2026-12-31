package secretbox

import (
	"encoding/base64"
	"strings"
	"testing"
)

const testMasterKey = "MDEyMzQ1Njc4OTAxMjM0NTY3ODkwMTIzNDU2Nzg5MDE="

func TestSealOpenRoundTrip(t *testing.T) {
	box, err := ParseMasterKey(testMasterKey)
	if err != nil {
		t.Fatal(err)
	}
	plain := []byte("idxa-fixture-not-real")
	aad := []byte("tenant-a:indexa")
	nonce, ciphertext, err := box.Seal(plain, aad)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(ciphertext), string(plain)) {
		t.Fatal("ciphertext must not contain the plaintext secret")
	}
	got, err := box.Open(nonce, ciphertext, aad)
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != string(plain) {
		t.Fatalf("got %q", got)
	}
}

func TestOpenRejectsWrongTenant(t *testing.T) {
	box, err := ParseMasterKey(testMasterKey)
	if err != nil {
		t.Fatal(err)
	}
	nonce, ciphertext, err := box.Seal([]byte("idxa-fixture-not-real"), []byte("tenant-a:indexa"))
	if err != nil {
		t.Fatal(err)
	}
	if _, err := box.Open(nonce, ciphertext, []byte("tenant-b:indexa")); err == nil {
		t.Fatal("expected decrypt to fail for another book")
	}
}

func TestParseMasterKeyRejectsShortAndEmpty(t *testing.T) {
	if _, err := ParseMasterKey(""); err == nil {
		t.Fatal("expected empty master key to fail")
	}
	short := base64.StdEncoding.EncodeToString([]byte("too-short"))
	if _, err := ParseMasterKey(short); err == nil {
		t.Fatal("expected short master key to fail")
	}
}
