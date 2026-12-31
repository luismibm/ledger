"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { Glyph } from "@/components/Glyph";
import { api, type Account, type Book, type CashFlow, type Journal } from "@/lib/api";
import {
  currentMonthKey,
  formatDayHeading,
  formatMonthTitle,
  monthEnd,
  monthKey,
  monthStart,
  shiftMonth,
} from "@/lib/dates";
import { defaultMonth, indexAccounts, sortJournalsNewest, toJournalRow } from "@/lib/journal-view";
import { categoryLook } from "@/lib/look";
import { formatMinorAbs, formatMinorIncome } from "@/lib/money";

export default function JournalsPage() {
  const { id } = useParams<{ id: string }>();
  const [book, setBook] = useState<Book | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [journals, setJournals] = useState<Journal[]>([]);
  const [month, setMonth] = useState(currentMonthKey());
  const [flow, setFlow] = useState<CashFlow | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    Promise.all([
      api<Book>(`/api/books/${id}`),
      api<{ accounts: Account[] }>(`/api/books/${id}/accounts`),
      api<{ journals: Journal[] }>(`/api/books/${id}/journals`),
    ])
      .then(([nextBook, accountPayload, journalPayload]) => {
        if (!alive) return;
        setBook(nextBook);
        setAccounts(accountPayload.accounts);
        setJournals(journalPayload.journals);
        setMonth(defaultMonth(journalPayload.journals));
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!alive) return;
        setError(err instanceof Error ? err.message : "No se pudieron cargar los asientos");
        setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [id]);

  useEffect(() => {
    if (loading) return;
    let alive = true;
    api<CashFlow>(`/api/books/${id}/cashflow?from=${monthStart(month)}&to=${monthEnd(month)}`)
      .then((payload) => {
        if (alive) setFlow(payload);
      })
      .catch(() => {
        if (alive) setFlow(null);
      });
    return () => {
      alive = false;
    };
  }, [id, month, loading]);

  const groups = useMemo(() => {
    const byId = indexAccounts(accounts);
    const rows = sortJournalsNewest(journals)
      .filter((journal) => monthKey(journal.tx_date) === month)
      .map((journal) => toJournalRow(journal, byId, book?.base_currency ?? "EUR"));
    const grouped: { date: string; rows: typeof rows }[] = [];
    for (const row of rows) {
      const last = grouped.at(-1);
      if (last && last.date === row.date) last.rows.push(row);
      else grouped.push({ date: row.date, rows: [row] });
    }
    return grouped;
  }, [accounts, journals, book?.base_currency, month]);

  const currency = book?.base_currency ?? "EUR";

  return (
    <div>
      <div className="monthbar">
        <button type="button" aria-label="Mes anterior" onClick={() => setMonth((current) => shiftMonth(current, -1))}>
          ‹
        </button>
        <strong>{formatMonthTitle(month)}</strong>
        <button type="button" aria-label="Mes siguiente" onClick={() => setMonth((current) => shiftMonth(current, 1))}>
          ›
        </button>
      </div>
      <div className="stats" style={{ marginTop: 4, gridTemplateColumns: "1fr 1fr" }}>
        <div className="st">
          <div className="k">Ingresos</div>
          <div className="v green">{formatMinorAbs(flow?.income_minor ?? 0, currency)}</div>
        </div>
        <div className="st">
          <div className="k">Gastos</div>
          <div className="v">{formatMinorAbs(flow?.expense_minor ?? 0, currency)}</div>
        </div>
      </div>

      {loading ? <p className="status">Cargando asientos…</p> : null}
      {error ? <p className="status err">{error}</p> : null}
      {!loading && !error && groups.length === 0 ? <p className="status">No hay asientos en este mes.</p> : null}

      {groups.map((group) => (
        <section key={group.date}>
          <div className="sec-h">
            <span>{formatDayHeading(group.date)}</span>
          </div>
          <div className="grp">
            {group.rows.map((journal) => {
              const look =
                journal.kind === "income"
                  ? { color: "var(--income)", background: "var(--income-soft)", icon: "income" }
                  : journal.kind === "transfer"
                    ? { color: "var(--sec)", background: "var(--fill2)", icon: "transfer" }
                    : categoryLook(journal.accountSubtitle || journal.title);
              return (
                <div key={journal.id} className="r">
                  <div className="ic rnd" style={{ background: look.background, color: look.color }}>
                    <Glyph name={look.icon} />
                  </div>
                  <div className="tx">
                    <div className={`a${journal.kind === "transfer" ? " gray" : ""}`}>{journal.title}</div>
                    <div className="b">{journal.accountSubtitle}</div>
                  </div>
                  <div className={`amt${journal.kind === "income" ? " green" : journal.kind === "transfer" ? " gray" : ""}`}>
                    {journal.kind === "income"
                      ? formatMinorIncome(journal.amountMinor, journal.currency)
                      : formatMinorAbs(journal.amountMinor, journal.currency)}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
