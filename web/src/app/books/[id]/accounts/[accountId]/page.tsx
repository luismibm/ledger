"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Glyph } from "@/components/Glyph";
import { Sparkline } from "@/components/Sparkline";
import { api, type Account, type Balance, type Book, type Journal } from "@/lib/api";
import { formatShortDate } from "@/lib/dates";
import { indexAccounts } from "@/lib/journal-view";
import { formatMinorAbs, formatMinorIncome, splitMinor } from "@/lib/money";
import { balanceOf, parentLabel } from "@/lib/wealth";

type Range = "3M" | "1A" | "Todo";

function monthsAgo(months: number) {
  const date = new Date();
  date.setMonth(date.getMonth() - months);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export default function AccountDetailPage() {
  const { id, accountId } = useParams<{ id: string; accountId: string }>();
  const router = useRouter();
  const [book, setBook] = useState<Book | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [balances, setBalances] = useState<Balance[]>([]);
  const [journals, setJournals] = useState<Journal[]>([]);
  const [range, setRange] = useState<Range>("1A");
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    Promise.all([
      api<Book>(`/api/books/${id}`),
      api<{ accounts: Account[] }>(`/api/books/${id}/accounts`),
      api<{ balances: Balance[] }>(`/api/books/${id}/balances`),
      api<{ journals: Journal[] }>(`/api/books/${id}/journals`),
    ])
      .then(([nextBook, accountPayload, balancePayload, journalPayload]) => {
        if (!alive) return;
        setBook(nextBook);
        setAccounts(accountPayload.accounts);
        setBalances(balancePayload.balances);
        setJournals(journalPayload.journals);
      })
      .catch((err: unknown) => {
        if (alive) setError(err instanceof Error ? err.message : "No se pudo cargar la cuenta");
      });
    return () => {
      alive = false;
    };
  }, [id]);

  const account = accounts.find((item) => item.id === accountId);
  const byId = useMemo(() => indexAccounts(accounts), [accounts]);
  const currency = book?.base_currency ?? account?.currency ?? "EUR";
  const current = balanceOf(accountId, balances);

  const movements = useMemo(() => {
    return journals
      .filter((journal) => journal.postings.some((posting) => posting.account_id === accountId))
      .sort((a, b) => b.tx_date.localeCompare(a.tx_date) || b.id.localeCompare(a.id));
  }, [journals, accountId]);

  const series = useMemo(() => {
    const ordered = [...journals].sort((a, b) => a.tx_date.localeCompare(b.tx_date) || a.id.localeCompare(b.id));
    let total = 0;
    const points: { date: string; value: number }[] = [];
    for (const journal of ordered) {
      const touched = journal.postings.some((posting) => posting.account_id === accountId);
      if (!touched) continue;
      for (const posting of journal.postings) {
        if (posting.account_id === accountId) total += posting.amount_minor;
      }
      const last = points.at(-1);
      if (last && last.date === journal.tx_date) last.value = total;
      else points.push({ date: journal.tx_date, value: total });
    }
    const from = range === "3M" ? monthsAgo(3) : range === "1A" ? monthsAgo(12) : "";
    return from ? points.filter((point) => point.date >= from) : points;
  }, [journals, accountId, range]);

  const contributed = movements.reduce((sum, journal) => {
    const posting = journal.postings.find((item) => item.account_id === accountId);
    return posting && posting.amount_minor > 0 ? sum + posting.amount_minor : sum;
  }, 0);
  const gain = current - contributed;
  const gainPct = contributed !== 0 ? (gain / contributed) * 100 : 0;
  const parts = splitMinor(current, currency);

  return (
    <div className="page">
      <button type="button" className="back" onClick={() => router.push(`/books/${id}`)}>
        <Glyph name="back" size={18} />
        <span>Patrimonio</span>
      </button>
      <div className="chero">
        <div className="nm">{account?.name ?? "Cuenta"}</div>
        <div className="inst">{account ? parentLabel(account, byId) : ""}</div>
        <div className="big" style={{ marginTop: 10 }}>
          {parts.whole}
          <span className="c">{parts.rest}</span>
        </div>
      </div>
      {error ? <p className="status err">{error}</p> : null}
      <div className="stats">
        <div className="st">
          <div className="k">Valor actual</div>
          <div className="v">{formatMinorAbs(current, currency)}</div>
        </div>
        <div className="st">
          <div className="k">Aportado</div>
          <div className="v">{formatMinorAbs(contributed, currency)}</div>
        </div>
        <div className="st">
          <div className="k">Ganancia</div>
          <div className={`v${gain >= 0 ? " green" : ""}`}>{gain >= 0 ? formatMinorIncome(gain, currency) : formatMinorAbs(gain, currency)}</div>
          <div className="p">
            {gainPct >= 0 ? "+" : ""}
            {gainPct.toFixed(1).replace(".", ",")} %
          </div>
        </div>
      </div>
      <div className="chart">
        <div className="top">
          <span className="k">Valor</span>
          <div className="seg2">
            {(["3M", "1A", "Todo"] as Range[]).map((item) => (
              <button key={item} type="button" className={range === item ? "on" : ""} onClick={() => setRange(item)}>
                {item}
              </button>
            ))}
          </div>
        </div>
        <div style={{ marginTop: 8 }}>
          <Sparkline values={series.map((point) => point.value)} width={320} height={120} fluid />
        </div>
        <div className="chart src">
          <span style={{ width: 7, height: 7, borderRadius: "50%", background: "var(--accent)", display: "inline-block" }} />
          Saldo del libro
        </div>
      </div>
      <div className="sec-h">
        <span>Movimientos</span>
        <Link href={`/books/${id}/journals`} className="t link" style={{ fontSize: 15 }}>
          Ver todos
        </Link>
      </div>
      <div className="grp">
        {movements.slice(0, 8).map((journal) => {
          const posting = journal.postings.find((item) => item.account_id === accountId);
          const amount = posting?.amount_minor ?? 0;
          return (
            <div key={journal.id} className="r">
              <div className="ic rnd" style={{ background: "var(--fill2)", color: "var(--sec)" }}>
                <Glyph name="transfer" />
              </div>
              <div className="tx">
                <div className="a">{journal.description}</div>
                <div className="b">
                  {formatShortDate(journal.tx_date)}
                  {journal.postings
                    .filter((item) => item.account_id !== accountId)
                    .map((item) => byId.get(item.account_id)?.name)
                    .filter(Boolean)
                    .slice(0, 1)
                    .map((name) => ` · ${name}`)}
                </div>
              </div>
              <div className={`amt${amount >= 0 ? " gray" : ""}`}>
                {amount >= 0 ? formatMinorIncome(amount, currency) : formatMinorAbs(amount, currency)}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
