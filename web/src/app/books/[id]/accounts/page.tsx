"use client";

import { FormEvent, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { api, type Account, type Book } from "@/lib/api";

export default function AccountsPage() {
  const { id } = useParams<{ id: string }>();
  const [book, setBook] = useState<Book | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [name, setName] = useState("");
  const [parentId, setParentId] = useState("");
  const [error, setError] = useState("");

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
    const parent = accounts.find((account) => account.id === parentId);
    if (!parent) return;
    try {
      await api(`/api/books/${id}/accounts`, {
        method: "POST",
        body: JSON.stringify({
          parent_id: parent.id,
          root_type: parent.root_type,
          name,
          currency: parent.currency ?? book?.base_currency ?? "EUR",
        }),
      });
      setName("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo crear la cuenta");
    }
  }

  const canPost = book?.role === "owner" || book?.role === "member";

  return (
    <div>
      <h1 className="text-4xl">Plan de cuentas</h1>
      <ul className="mt-6 divide-y divide-line rounded-2xl border border-line bg-card">
        {accounts.map((account) => (
          <li
            key={account.id}
            className="flex items-center justify-between px-4 py-3"
            style={{ paddingLeft: 16 + account.depth * 16 }}
          >
            <span>{account.name}</span>
            <span className="text-sm text-muted">{account.root_type}</span>
          </li>
        ))}
      </ul>

      {canPost ? (
        <form onSubmit={createAccount} className="mt-6 space-y-3 rounded-2xl border border-line bg-card p-4">
          <h2 className="text-xl">Nueva cuenta</h2>
          <select
            className="w-full rounded-xl border border-line bg-paper px-3 py-3"
            value={parentId}
            onChange={(e) => setParentId(e.target.value)}
            required
          >
            <option value="">Cuenta padre</option>
            {accounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.name}
              </option>
            ))}
          </select>
          <input
            className="w-full rounded-xl border border-line bg-paper px-3 py-3"
            placeholder="Nombre"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
          <button className="rounded-xl bg-pine px-4 py-3 text-paper">Crear cuenta</button>
        </form>
      ) : null}
      {error ? <p className="mt-4 text-sm text-copper">{error}</p> : null}
    </div>
  );
}
