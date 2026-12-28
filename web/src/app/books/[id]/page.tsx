"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { api, type Balance, type Book, type CashFlow } from "@/lib/api";
import { formatMinor } from "@/lib/money";

function monthRange() {
  const now = new Date();
  const from = new Date(now.getFullYear(), now.getMonth(), 1);
  const to = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  const iso = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return { from: iso(from), to: iso(to) };
}

export default function BookHomePage() {
  const { id } = useParams<{ id: string }>();
  const [book, setBook] = useState<Book | null>(null);
  const [balances, setBalances] = useState<Balance[]>([]);
  const [flow, setFlow] = useState<CashFlow | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const range = monthRange();
    Promise.all([
      api<Book>(`/api/books/${id}`),
      api<{ balances: Balance[] }>(`/api/books/${id}/balances`),
      api<CashFlow>(`/api/books/${id}/cashflow?from=${range.from}&to=${range.to}`),
    ])
      .then(([nextBook, nextBalances, nextFlow]) => {
        setBook(nextBook);
        setBalances(nextBalances.balances.filter((row) => row.balance_minor !== 0 || row.rolled_balance_minor !== 0));
        setFlow(nextFlow);
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : "No se pudo cargar el libro");
      });
  }, [id]);

  if (error) return <p className="text-copper">{error}</p>;
  if (!book) return <p className="text-muted">Cargando libro…</p>;

  return (
    <div>
      <p className="text-sm uppercase tracking-[0.2em] text-muted">{book.role}</p>
      <h1 className="mt-1 text-4xl">{book.name}</h1>

      {flow ? (
        <section className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
          {[
            ["Ingresos", flow.income_minor],
            ["Gastos", flow.expense_minor],
            ["Ahorro", flow.savings_investment_minor],
            ["Superávit", flow.surplus_minor],
          ].map(([label, amount]) => (
            <div key={String(label)} className="rounded-2xl border border-line bg-card p-4">
              <p className="text-sm text-muted">{label}</p>
              <p className="mt-1 text-xl">{formatMinor(Number(amount), book.base_currency)}</p>
            </div>
          ))}
        </section>
      ) : null}

      <section className="mt-8">
        <h2 className="text-2xl">Saldos</h2>
        <ul className="mt-3 divide-y divide-line rounded-2xl border border-line bg-card">
          {balances.map((row) => (
            <li key={row.account_id} className="flex items-center justify-between px-4 py-3">
              <span>{row.name}</span>
              <span>{formatMinor(row.rolled_balance_minor, book.base_currency)}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
