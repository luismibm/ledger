"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { DashboardModule } from "@/components/DashboardModule";
import { TransactionRow } from "@/components/TransactionRow";
import { Button } from "@/components/ui/button";
import { api, type Account, type Book, type Journal } from "@/lib/api";
import { indexAccounts, sortJournalsNewest, toJournalRow } from "@/lib/journal-view";

export function RecentTransactionsModule({ bookId }: { bookId: string }) {
  const [book, setBook] = useState<Book | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [journals, setJournals] = useState<Journal[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    Promise.all([
      api<Book>(`/api/books/${bookId}`),
      api<{ accounts: Account[] }>(`/api/books/${bookId}/accounts`),
      api<{ journals: Journal[] }>(`/api/books/${bookId}/journals`),
    ])
      .then(([nextBook, accountPayload, journalPayload]) => {
        if (!alive) return;
        setBook(nextBook);
        setAccounts(accountPayload.accounts);
        setJournals(journalPayload.journals);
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
  }, [bookId]);

  const rows = useMemo(() => {
    const byId = indexAccounts(accounts);
    return sortJournalsNewest(journals)
      .slice(0, 3)
      .map((journal) => toJournalRow(journal, byId, book?.base_currency ?? "EUR"));
  }, [accounts, journals, book?.base_currency]);

  return (
    <DashboardModule title="Últimos asientos">
      {loading ? <p className="text-sm text-muted-foreground">Cargando asientos…</p> : null}
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {!loading && !error && journals.length === 0 ? (
        <p className="text-sm text-muted-foreground">Todavía no hay asientos.</p>
      ) : null}
      {!loading && !error && rows.length > 0 ? (
        <div>
          <div className="divide-y">
            {rows.map((journal) => (
              <TransactionRow
                key={journal.id}
                title={journal.title}
                subtitle={journal.homeSubtitle}
                amountMinor={journal.amountMinor}
                currency={journal.currency}
                income={journal.income}
                kind={journal.kind}
              />
            ))}
          </div>
          <Button
            variant="outline"
            className="mt-2 w-full"
            nativeButton={false}
            render={<Link href={`/books/${bookId}/journals`} />}
          >
            Ver todos los asientos
          </Button>
        </div>
      ) : null}
    </DashboardModule>
  );
}
