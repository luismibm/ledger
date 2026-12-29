"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { RiArrowLeftSLine, RiArrowRightSLine } from "@remixicon/react";
import { TransactionRow } from "@/components/TransactionRow";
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
      <div className="mb-3 flex items-center justify-between gap-3">
        <button
          type="button"
          className="flex size-8 items-center justify-center text-muted-foreground"
          aria-label="Mes anterior"
          onClick={() => setMonth((current) => shiftMonth(current, -1))}
        >
          <RiArrowLeftSLine className="size-5" />
        </button>
        <div className="text-center">
          <h1 className="text-base font-semibold">{formatMonthTitle(month)}</h1>
          <p className="text-sm text-muted-foreground">
            Ingresos {formatMinorAbs(flow?.income_minor ?? 0, currency)}
            <span className="mx-2">Gastos {formatMinorAbs(flow?.expense_minor ?? 0, currency)}</span>
          </p>
        </div>
        <button
          type="button"
          className="flex size-8 items-center justify-center text-muted-foreground"
          aria-label="Mes siguiente"
          onClick={() => setMonth((current) => shiftMonth(current, 1))}
        >
          <RiArrowRightSLine className="size-5" />
        </button>
      </div>

      {loading ? <p className="text-sm text-muted-foreground">Cargando asientos…</p> : null}
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {!loading && !error && groups.length === 0 ? (
        <p className="text-sm text-muted-foreground">No hay asientos en este mes.</p>
      ) : null}

      {!loading && !error && groups.length > 0 ? (
        <div className="bg-card px-3 ring-1 ring-foreground/10">
          {groups.map((group) => (
            <section key={group.date}>
              <h2 className="pt-3 text-xs text-muted-foreground">{formatDayHeading(group.date)}</h2>
              <div className="divide-y">
                {group.rows.map((journal) => (
                  <TransactionRow
                    key={journal.id}
                    title={journal.title}
                    subtitle={journal.accountSubtitle}
                    amountMinor={journal.amountMinor}
                    currency={journal.currency}
                    income={journal.income}
                    kind={journal.kind}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : null}
    </div>
  );
}
