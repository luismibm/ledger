import type { Account, Journal } from "@/lib/api";
import { currentMonthKey, formatShortDate, monthKey } from "@/lib/dates";

export type AccountMap = Map<string, Account>;

export function indexAccounts(accounts: Account[]): AccountMap {
  return new Map(accounts.map((account) => [account.id, account]));
}

export function accountPath(accountId: string, byId: AccountMap) {
  const parts: string[] = [];
  const seen = new Set<string>();
  let current = byId.get(accountId);
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    parts.unshift(current.name);
    current = current.parent_id ? byId.get(current.parent_id) : undefined;
  }
  return parts.join(":") || "Cuenta";
}

export function isFunding(account: Account | undefined) {
  return account?.root_type === "asset" || account?.root_type === "liability";
}

export function postingAccounts(accounts: Account[]) {
  return accounts.filter((account) => account.currency && account.is_active !== false);
}

export type JournalLineView = {
  accountId: string;
  amountMinor: number;
  currency: string;
  label: string;
  path: string;
  funding: boolean;
};

export type JournalKind = "income" | "expense" | "transfer" | "other";

export type JournalCardView = {
  id: string;
  title: string;
  date: string;
  status: Journal["status"];
  paymentLabel: string;
  amountMinor: number;
  currency: string;
  lines: JournalLineView[];
  sumMinor: number;
};

export type JournalRowView = {
  id: string;
  title: string;
  date: string;
  kind: JournalKind;
  accountSubtitle: string;
  homeSubtitle: string;
  amountMinor: number;
  currency: string;
  income: boolean;
};

export function toJournalCard(
  journal: Journal,
  byId: AccountMap,
  fallbackCurrency: string,
): JournalCardView {
  const ordered = [...journal.postings].sort(
    (a, b) => (a.line_order ?? 0) - (b.line_order ?? 0),
  );
  const lines: JournalLineView[] = ordered.map((posting) => {
    const account = byId.get(posting.account_id);
    return {
      accountId: posting.account_id,
      amountMinor: posting.amount_minor,
      currency: posting.currency || fallbackCurrency,
      label: account?.name ?? "Cuenta",
      path: accountPath(posting.account_id, byId),
      funding: isFunding(account),
    };
  });

  const rest = lines.filter((line) => !line.funding);
  const funding = lines.filter((line) => line.funding);
  const expenseSum = rest
    .filter((line) => byId.get(line.accountId)?.root_type === "expense")
    .reduce((sum, line) => sum + line.amountMinor, 0);
  const incomeSum = rest
    .filter((line) => byId.get(line.accountId)?.root_type === "income")
    .reduce((sum, line) => sum + line.amountMinor, 0);
  const fundingAbs = funding.reduce(
    (max, line) => Math.max(max, Math.abs(line.amountMinor)),
    0,
  );
  const amountMinor =
    expenseSum !== 0
      ? Math.abs(expenseSum)
      : incomeSum !== 0
        ? Math.abs(incomeSum)
        : fundingAbs;
  const payFrom = funding.find((line) => line.amountMinor < 0) ?? funding[0];

  return {
    id: journal.id,
    title: journal.description,
    date: journal.tx_date,
    status: journal.status,
    paymentLabel: payFrom?.label ?? rest[0]?.label ?? "",
    amountMinor,
    currency: journal.postings[0]?.currency ?? fallbackCurrency,
    lines: [...rest, ...funding],
    sumMinor: journal.postings.reduce((sum, posting) => sum + posting.amount_minor, 0),
  };
}

export function toJournalRow(
  journal: Journal,
  byId: AccountMap,
  fallbackCurrency: string,
): JournalRowView {
  const card = toJournalCard(journal, byId, fallbackCurrency);
  const funding = card.lines.filter((line) => line.funding);
  const rest = card.lines.filter((line) => !line.funding);
  const hasIncome = rest.some((line) => byId.get(line.accountId)?.root_type === "income");
  const hasExpense = rest.some((line) => byId.get(line.accountId)?.root_type === "expense");
  const transfer = rest.length === 0 && funding.length >= 2;
  const from = funding.find((line) => line.amountMinor < 0);
  const to = funding.find((line) => line.amountMinor > 0);

  let kind: JournalKind = "other";
  if (transfer) kind = "transfer";
  else if (hasIncome && !hasExpense) kind = "income";
  else if (hasExpense) kind = "expense";

  const accountSubtitle =
    kind === "transfer"
      ? `${from?.label ?? "Origen"} → ${to?.label ?? "Destino"}`
      : (card.paymentLabel || rest[0]?.label || "");

  return {
    id: card.id,
    title: card.title,
    date: card.date,
    kind,
    accountSubtitle,
    homeSubtitle:
      kind === "transfer"
        ? accountSubtitle
        : `${formatShortDate(card.date)} · ${accountSubtitle}`,
    amountMinor: card.amountMinor,
    currency: card.currency,
    income: kind === "income",
  };
}

export function defaultMonth(journals: Journal[], today = new Date()) {
  const current = currentMonthKey(today);
  const months = [...new Set(journals.map((journal) => monthKey(journal.tx_date)))].sort();
  if (months.includes(current)) return current;
  return months.at(-1) ?? current;
}

export function sortJournalsNewest(journals: Journal[]) {
  return [...journals].sort((a, b) => b.tx_date.localeCompare(a.tx_date) || b.id.localeCompare(a.id));
}
