import type { Account, Balance, Journal } from "@/lib/api";
import { indexAccounts, isFunding } from "@/lib/journal-view";

export type WealthGroup = "liquidez" | "objetivos" | "inversiones" | "deudas";

export function postingWealthAccounts(accounts: Account[]) {
  return accounts.filter(
    (account) =>
      account.currency &&
      account.is_active !== false &&
      (account.root_type === "asset" || account.root_type === "liability"),
  );
}

export function accountGroup(account: Account, byId: Map<string, Account>): WealthGroup {
  if (account.root_type === "liability") return "deudas";
  const names: string[] = [];
  let current: Account | undefined = account;
  const seen = new Set<string>();
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    names.push(current.name.toLowerCase());
    current = current.parent_id ? byId.get(current.parent_id) : undefined;
  }
  const haystack = names.join(" ");
  if (/(objetivo|viaje|tecnolog)/.test(haystack)) return "objetivos";
  if (/(indexa|fondo|invers|broker)/.test(haystack)) return "inversiones";
  return "liquidez";
}

export function balanceOf(accountId: string, balances: Balance[]) {
  return balances.find((item) => item.account_id === accountId)?.balance_minor ?? 0;
}

export function netWorth(accounts: Account[], balances: Balance[]) {
  return postingWealthAccounts(accounts).reduce((sum, account) => {
    const amount = balanceOf(account.id, balances);
    return account.root_type === "liability" ? sum + amount : sum + amount;
  }, 0);
}

export function parentLabel(account: Account, byId: Map<string, Account>) {
  if (!account.parent_id) return "";
  return byId.get(account.parent_id)?.name ?? "";
}

export function netWorthSeries(accounts: Account[], journals: Journal[]) {
  const byId = indexAccounts(accounts);
  const funding = new Set(postingWealthAccounts(accounts).map((account) => account.id));
  const ordered = [...journals].sort((a, b) => a.tx_date.localeCompare(b.tx_date) || a.id.localeCompare(b.id));
  let total = 0;
  const points: { date: string; value: number }[] = [];
  for (const journal of ordered) {
    for (const posting of journal.postings) {
      if (funding.has(posting.account_id) && isFunding(byId.get(posting.account_id))) {
        total += posting.amount_minor;
      }
    }
    const last = points.at(-1);
    if (last && last.date === journal.tx_date) last.value = total;
    else points.push({ date: journal.tx_date, value: total });
  }
  return points;
}

export function valueOnOrBefore(points: { date: string; value: number }[], date: string) {
  let value = 0;
  for (const point of points) {
    if (point.date > date) break;
    value = point.value;
  }
  return value;
}
