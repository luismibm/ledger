"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Glyph } from "@/components/Glyph";
import { api, type Account, type Book } from "@/lib/api";

const ROOT_TYPES = [
  { value: "asset", label: "Activo" },
  { value: "liability", label: "Pasivo" },
  { value: "equity", label: "Patrimonio" },
  { value: "income", label: "Ingreso" },
  { value: "expense", label: "Gasto" },
];

function rootLabel(rootType: string) {
  return ROOT_TYPES.find((type) => type.value === rootType)?.label ?? rootType;
}

function treeAccounts(accounts: Account[]) {
  const children = new Map<string | null, Account[]>();
  for (const account of accounts) {
    const key = account.parent_id;
    const list = children.get(key) ?? [];
    list.push(account);
    children.set(key, list);
  }
  const ordered: Account[] = [];
  const walk = (parentId: string | null) => {
    for (const account of children.get(parentId) ?? []) {
      ordered.push(account);
      walk(account.id);
    }
  };
  walk(null);
  return ordered.length === accounts.length ? ordered : accounts;
}

export default function AccountsPage() {
  const { id } = useParams<{ id: string }>();
  const [book, setBook] = useState<Book | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [name, setName] = useState("");
  const [parentId, setParentId] = useState("");
  const [rootType, setRootType] = useState("asset");
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");

  async function load() {
    const [nextBook, payload] = await Promise.all([
      api<Book>(`/api/books/${id}`),
      api<{ accounts: Account[] }>(`/api/books/${id}/accounts`),
    ]);
    setBook(nextBook);
    setAccounts(payload.accounts);
  }

  useEffect(() => {
    let alive = true;
    Promise.all([
      api<Book>(`/api/books/${id}`),
      api<{ accounts: Account[] }>(`/api/books/${id}/accounts`),
    ])
      .then(([nextBook, payload]) => {
        if (!alive) return;
        setBook(nextBook);
        setAccounts(payload.accounts);
      })
      .catch((err: unknown) => {
        if (alive) {
          setError(err instanceof Error ? err.message : "No se pudieron cargar las cuentas");
        }
      });
    return () => {
      alive = false;
    };
  }, [id]);

  async function createAccount(event: FormEvent) {
    event.preventDefault();
    setFormError("");
    const parent = accounts.find((account) => account.id === parentId);
    try {
      await api(`/api/books/${id}/accounts`, {
        method: "POST",
        body: JSON.stringify(
          parent
            ? {
                parent_id: parent.id,
                root_type: parent.root_type,
                name,
                currency: parent.currency ?? book?.base_currency ?? "EUR",
              }
            : {
                root_type: rootType,
                name,
              },
        ),
      });
      setName("");
      await load();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "No se pudo crear la cuenta");
    }
  }

  const canPost = book?.role === "owner" || book?.role === "member";

  return (
    <div>
      {error ? <p className="status err">{error}</p> : null}
      <div className="grp plain" style={{ marginTop: 12 }}>
        {treeAccounts(accounts).map((account) => {
          const row = (
            <>
              <div className="tx">
                <div className="a">{account.name}</div>
                <div className="b">{rootLabel(account.root_type)}</div>
              </div>
              {account.currency ? (
                <div className="ch">
                  <Glyph name="chevron" size={14} />
                </div>
              ) : null}
            </>
          );
          return account.currency ? (
            <Link
              key={account.id}
              href={`/books/${id}/accounts/${account.id}`}
              className="r"
              style={{ paddingLeft: 16 + account.depth * 14 }}
            >
              {row}
            </Link>
          ) : (
            <div key={account.id} className="r" style={{ paddingLeft: 16 + account.depth * 14 }}>
              {row}
            </div>
          );
        })}
      </div>

      {canPost ? (
        <form onSubmit={createAccount} className="form" style={{ marginTop: 16, padding: 16 }}>
          <h2 style={{ fontSize: 17, fontWeight: 600, marginBottom: 12 }}>Nueva cuenta</h2>
          <select className="fr" value={parentId} onChange={(e) => setParentId(e.target.value)} style={{ width: "100%" }}>
            <option value="">Sin cuenta padre</option>
            {accounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.name}
              </option>
            ))}
          </select>
          {!parentId ? (
            <select className="fr" value={rootType} onChange={(e) => setRootType(e.target.value)} required style={{ width: "100%" }}>
              {ROOT_TYPES.map((type) => (
                <option key={type.value} value={type.value}>
                  {type.label}
                </option>
              ))}
            </select>
          ) : null}
          <label className="fr">
            <span className="k">Nombre</span>
            <input value={name} onChange={(e) => setName(e.target.value)} required />
          </label>
          {formError ? <p className="status err">{formError}</p> : null}
          <button type="submit" className="key save" style={{ width: "100%", marginTop: 12 }}>
            Crear cuenta
          </button>
        </form>
      ) : null}
    </div>
  );
}
