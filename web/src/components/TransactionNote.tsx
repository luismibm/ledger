import { formatMinorAbs, formatMinorIncome, formatMinorOutflow } from "@/lib/money";
import type { JournalKind } from "@/lib/journal-view";

export type NoteKind = "expense" | "income" | "transfer" | "other";

function noteKind(kind: JournalKind): NoteKind {
  if (kind === "income" || kind === "transfer" || kind === "expense") return kind;
  return "other";
}

function formatNoteAmount(kind: NoteKind, amountMinor: number, currency: string) {
  const formatted =
    kind === "income"
      ? formatMinorIncome(amountMinor, currency)
      : kind === "expense"
        ? formatMinorOutflow(amountMinor, currency)
        : formatMinorAbs(amountMinor, currency);
  return formatted.replace(/\u00a0/g, " ");
}

export function TransactionNote({
  kind,
  concept,
  account,
  amountMinor,
  currency,
}: {
  kind: JournalKind;
  concept: string;
  account: string;
  amountMinor: number;
  currency: string;
}) {
  const note = noteKind(kind);
  return (
    <article className="note" data-kind={note}>
      <span className="note-text">
        <span className="note-concept">{concept}</span>
        <span className="note-account">{account}</span>
      </span>
      <span className="note-amount">{formatNoteAmount(note, amountMinor, currency)}</span>
    </article>
  );
}
