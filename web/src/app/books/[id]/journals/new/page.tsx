"use client";

import { FormEvent, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { api, type Account, type Book } from "@/lib/api";
import { parseMajorToMinor } from "@/lib/money";

type Line = { account_id: string; amount: string };

export default function NewJournalPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [book, setBook] = useState<Book | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [description, setDescription] = useState("");
  const [lines, setLines] = useState<Line[]>([
    { account_id: "", amount: "" },
    { account_id: "", amount: "" },
  ]);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([
      api<Book>(`/api/books/${id}`),
      api<{ accounts: Account[] }>(`/api/books/${id}/accounts`),
    ])
      .then(([nextBook, payload]) => {
        setBook(nextBook);
        setAccounts(payload.accounts.filter((account) => account.currency));
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : "No se pudo preparar el asiento");
      });
  }, [id]);

  function updateLine(index: number, patch: Partial<Line>) {
    setLines((current) => current.map((line, i) => (i === index ? { ...line, ...patch } : line)));
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    try {
      await api(`/api/books/${id}/journals`, {
        method: "POST",
        body: JSON.stringify({
          tx_date: date,
          description,
          status: "posted",
          postings: lines.map((line) => ({
            account_id: line.account_id,
            amount_minor: parseMajorToMinor(line.amount),
            currency: book?.base_currency ?? "EUR",
          })),
        }),
      });
      router.push(`/books/${id}/journals`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo asentar");
    }
  }

  return (
    <div>
      <h1 className="text-4xl">Nuevo asiento</h1>
      <form onSubmit={onSubmit} className="mt-6 space-y-4">
        <input
          className="w-full rounded-xl border border-line bg-card px-3 py-3"
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          required
        />
        <input
          className="w-full rounded-xl border border-line bg-card px-3 py-3"
          placeholder="Concepto"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          required
        />
        {lines.map((line, index) => (
          <div key={index} className="grid gap-2 md:grid-cols-[1fr_8rem]">
            <select
              className="rounded-xl border border-line bg-card px-3 py-3"
              value={line.account_id}
              onChange={(e) => updateLine(index, { account_id: e.target.value })}
              required
            >
              <option value="">Cuenta</option>
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name}
                </option>
              ))}
            </select>
            <input
              className="rounded-xl border border-line bg-card px-3 py-3"
              placeholder="0,00"
              value={line.amount}
              onChange={(e) => updateLine(index, { amount: e.target.value })}
              required
            />
          </div>
        ))}
        <button
          type="button"
          className="text-sm underline"
          onClick={() => setLines((current) => [...current, { account_id: "", amount: "" }])}
        >
          Añadir línea
        </button>
        <p className="text-sm text-muted">Debe positivo, haber negativo. La suma tiene que ser cero.</p>
        <button className="rounded-xl bg-pine px-4 py-3 text-paper">Guardar asiento</button>
      </form>
      {error ? <p className="mt-4 text-sm text-copper">{error}</p> : null}
    </div>
  );
}
