"use client";

import { FormEvent, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { api, type Account, type Book } from "@/lib/api";

const fieldClass =
  "h-10 w-full rounded-none border border-input bg-card px-2.5 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/50";

const ROOT_TYPES = [
  { value: "asset", label: "Activo" },
  { value: "liability", label: "Pasivo" },
  { value: "equity", label: "Patrimonio" },
  { value: "income", label: "Ingreso" },
  { value: "expense", label: "Gasto" },
];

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
      <h1 className="text-lg font-semibold">Cuentas</h1>
      {error ? <p className="mt-3 text-sm text-destructive">{error}</p> : null}
      <ul className="mt-4 divide-y bg-card ring-1 ring-foreground/10">
        {accounts.map((account) => (
          <li
            key={account.id}
            className="flex items-center justify-between px-3 py-2.5"
            style={{ paddingLeft: 12 + account.depth * 16 }}
          >
            <span>{account.name}</span>
            <span className="text-sm text-primary/80">{account.root_type}</span>
          </li>
        ))}
      </ul>

      {canPost ? (
        <form onSubmit={createAccount} className="mt-4 space-y-3 bg-card p-3 ring-1 ring-foreground/10">
          <h2 className="font-medium">Nueva cuenta</h2>
          <select
            className={fieldClass}
            value={parentId}
            onChange={(e) => setParentId(e.target.value)}
          >
            <option value="">Sin cuenta padre</option>
            {accounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.name}
              </option>
            ))}
          </select>
          {!parentId ? (
            <select
              className={fieldClass}
              value={rootType}
              onChange={(e) => setRootType(e.target.value)}
              required
            >
              {ROOT_TYPES.map((type) => (
                <option key={type.value} value={type.value}>
                  {type.label}
                </option>
              ))}
            </select>
          ) : null}
          <Input
            className="h-10 text-sm"
            placeholder="Nombre"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
          {formError ? <p className="text-sm text-destructive">{formError}</p> : null}
          <Button type="submit">Crear cuenta</Button>
        </form>
      ) : null}
    </div>
  );
}
