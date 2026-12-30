"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { SectionHeader } from "@/components/SectionHeader";
import { TransactionNote } from "@/components/TransactionNote";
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
import { formatMinorAbs } from "@/lib/money";

function displayAmount(amountMinor: number, currency: string) {
  return formatMinorAbs(amountMinor, currency).replace(/\u00a0/g, " ");
}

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
    api<CashFlow>(
      `/api/books/${id}/cashflow?from=${monthStart(month)}&to=${monthEnd(month)}`,
    )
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
      <div className="month">
        <button
          type="button"
          className="nav"
          aria-label="Mes anterior"
          onClick={() => setMonth((current) => shiftMonth(current, -1))}
        >
          ‹
        </button>
        <span>{formatMonthTitle(month)}</span>
        <button
          type="button"
          className="nav"
          aria-label="Mes siguiente"
          onClick={() => setMonth((current) => shiftMonth(current, 1))}
        >
          ›
        </button>
      </div>

      <div className="slip">
        <div>
          <div className="l">Ingresos</div>
          <div className="v">{displayAmount(flow?.income_minor ?? 0, currency)}</div>
        </div>
        <div>
          <div className="l">Gastos</div>
          <div className="v">{displayAmount(flow?.expense_minor ?? 0, currency)}</div>
        </div>
      </div>

      {loading ? <p className="diario-status">Cargando asientos…</p> : null}
      {error ? <p className="diario-status is-error">{error}</p> : null}
      {!loading && !error && groups.length === 0 ? (
        <p className="diario-status">No hay asientos en este mes.</p>
      ) : null}

      {!loading && !error && groups.length > 0 ? (
        <div className="notes">
          {groups.map((group) => (
            <div key={group.date} className="contents">
              <SectionHeader label={formatDayHeading(group.date)} />
              {group.rows.map((journal) => (
                <TransactionNote
                  key={journal.id}
                  kind={journal.kind}
                  concept={journal.title}
                  account={journal.accountSubtitle}
                  amountMinor={journal.amountMinor}
                  currency={journal.currency}
                />
              ))}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
