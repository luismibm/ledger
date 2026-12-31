"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { Glyph } from "@/components/Glyph";
import { Sparkline } from "@/components/Sparkline";
import { api, type Account, type Balance, type Book, type CashFlow, type Journal } from "@/lib/api";
import { currentMonthKey, formatMonthTitle, formatShortDate, monthEnd, monthStart, shiftMonth } from "@/lib/dates";
import { indexAccounts, sortJournalsNewest, toJournalRow } from "@/lib/journal-view";
import { categoryLook, groupLook } from "@/lib/look";
import { formatMinorAbs, formatMinorIncome, splitMinor } from "@/lib/money";
import {
  accountGroup,
  balanceOf,
  netWorth,
  netWorthSeries,
  parentLabel,
  postingWealthAccounts,
  valueOnOrBefore,
  type WealthGroup,
} from "@/lib/wealth";

const groups: { id: WealthGroup; label: string }[] = [
  { id: "liquidez", label: "Liquidez" },
  { id: "objetivos", label: "Objetivos" },
  { id: "inversiones", label: "Inversiones" },
  { id: "deudas", label: "Deudas" },
];

export default function BookHomePage() {
  const { id } = useParams<{ id: string }>();
  const [book, setBook] = useState<Book | null>(null);
  const [books, setBooks] = useState<Book[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [balances, setBalances] = useState<Balance[]>([]);
  const [journals, setJournals] = useState<Journal[]>([]);
  const [flow, setFlow] = useState<CashFlow | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    const month = currentMonthKey();
    Promise.all([
      api<Book>(`/api/books/${id}`),
      api<{ books: Book[] }>("/api/books"),
      api<{ accounts: Account[] }>(`/api/books/${id}/accounts`),
      api<{ balances: Balance[] }>(`/api/books/${id}/balances`),
      api<{ journals: Journal[] }>(`/api/books/${id}/journals`),
      api<CashFlow>(`/api/books/${id}/cashflow?from=${monthStart(month)}&to=${monthEnd(month)}`),
    ])
      .then(([nextBook, bookPayload, accountPayload, balancePayload, journalPayload, cashflow]) => {
        if (!alive) return;
        setBook(nextBook);
        setBooks(bookPayload.books);
        setAccounts(accountPayload.accounts);
        setBalances(balancePayload.balances);
        setJournals(journalPayload.journals);
        setFlow(cashflow);
      })
      .catch((err: unknown) => {
        if (alive) setError(err instanceof Error ? err.message : "No se pudo cargar el patrimonio");
      });
    return () => {
      alive = false;
    };
  }, [id]);

  const currency = book?.base_currency ?? "EUR";
  const byId = useMemo(() => indexAccounts(accounts), [accounts]);
  const worth = netWorth(accounts, balances);
  const series = useMemo(() => netWorthSeries(accounts, journals), [accounts, journals]);
  const previousMonth = shiftMonth(currentMonthKey(), -1);
  const previousWorth = valueOnOrBefore(series, monthEnd(previousMonth));
  const delta = worth - previousWorth;
  const deltaPct = previousWorth !== 0 ? (delta / Math.abs(previousWorth)) * 100 : 0;
  const monthsCovered =
    flow && flow.expense_minor > 0 ? Math.floor(worth / flow.expense_minor) : null;
  const parts = splitMinor(worth, currency);
  const recent = useMemo(() => {
    return sortJournalsNewest(journals)
      .slice(0, 3)
      .map((journal) => toJournalRow(journal, byId, currency));
  }, [journals, byId, currency]);

  return (
    <div className="page">
      <AppHeader book={book} books={books} />
      <div className="hero">
        <div className="cap">Patrimonio neto</div>
        <div className="row">
          <div className="big">
            {parts.whole}
            <span className="c">{parts.rest}</span>
          </div>
          <Sparkline values={series.map((point) => point.value)} />
        </div>
        {series.length > 1 ? (
          <div className="delta">
            <b className={delta < 0 ? "down" : undefined}>
              <Glyph name={delta < 0 ? "down" : "up"} size={13} />
              {formatMinorAbs(delta, currency)}
            </b>
            {previousWorth !== 0 ? (
              <span>
                · {deltaPct >= 0 ? "+" : ""}
                {deltaPct.toFixed(1).replace(".", ",")} % vs {formatMonthTitle(previousMonth).split(" ")[0].toLowerCase()}
              </span>
            ) : null}
          </div>
        ) : null}
        {monthsCovered !== null ? (
          <div className="fire">
            Cubre <b>{monthsCovered} meses</b> de gasto
          </div>
        ) : null}
      </div>

      {error ? <p className="status err">{error}</p> : null}

      {groups.map((group) => {
        const rows = postingWealthAccounts(accounts).filter(
          (account) => accountGroup(account, byId) === group.id,
        );
        if (rows.length === 0 && group.id !== "deudas") return null;
        const total = rows.reduce((sum, account) => sum + balanceOf(account.id, balances), 0);
        const look = groupLook(group.id);
        return (
          <section key={group.id}>
            <div className="sec-h">
              <span>{group.label}</span>
              <span className="t">{formatMinorAbs(total, currency)}</span>
            </div>
            <div className="grp">
              {rows.length === 0 ? (
                <div className="r">
                  <div className="ic" style={{ background: look.background, color: look.color }}>
                    <Glyph name="card" />
                  </div>
                  <div className="tx">
                    <div className="a gray">Sin deudas</div>
                  </div>
                </div>
              ) : (
                rows.map((account) => {
                  const amount = balanceOf(account.id, balances);
                  return (
                    <Link key={account.id} href={`/books/${id}/accounts/${account.id}`} className="r">
                      <div className="ic" style={{ background: look.background, color: look.color }}>
                        <Glyph name={group.id === "inversiones" ? "invest" : group.id === "objetivos" ? "goal" : group.id === "deudas" ? "card" : "bank"} />
                      </div>
                      <div className="tx">
                        <div className="a">{account.name}</div>
                        <div className="b">{parentLabel(account, byId)}</div>
                      </div>
                      <div className={`amt${amount === 0 ? " gray" : ""}`}>{formatMinorAbs(amount, currency)}</div>
                      <div className="ch">
                        <Glyph name="chevron" size={14} />
                      </div>
                    </Link>
                  );
                })
              )}
            </div>
          </section>
        );
      })}

      <div className="sec-h">
        <span>Últimos movimientos</span>
        <Link href={`/books/${id}/journals`} className="t link" style={{ fontSize: 15 }}>
          Ver todos
        </Link>
      </div>
      <div className="grp">
        {recent.length === 0 ? <p className="status">Todavía no hay movimientos.</p> : null}
        {recent.map((journal) => {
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
                <div className="b">
                  {formatShortDate(journal.date)} · {journal.accountSubtitle}
                </div>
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
    </div>
  );
}
