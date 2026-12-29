import {
  RiArrowLeftRightLine,
  RiArrowRightDownLine,
  RiArrowRightUpLine,
  RiFileList3Line,
} from "@remixicon/react";
import type { JournalKind } from "@/lib/journal-view";
import { formatMinorAbs, formatMinorIncome } from "@/lib/money";
import { cn } from "@/lib/utils";

const icons = {
  income: RiArrowRightDownLine,
  expense: RiArrowRightUpLine,
  transfer: RiArrowLeftRightLine,
  other: RiFileList3Line,
};

export function TransactionRow({
  title,
  subtitle,
  amountMinor,
  currency,
  income,
  kind,
}: {
  title: string;
  subtitle: string;
  amountMinor: number;
  currency: string;
  income: boolean;
  kind: JournalKind;
}) {
  const Icon = icons[kind];

  return (
    <div className="flex items-center gap-3 py-2.5">
      <span className="flex size-9 shrink-0 items-center justify-center bg-muted text-primary">
        <Icon className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{title}</p>
        <p className="truncate text-sm text-muted-foreground">{subtitle}</p>
      </div>
      <p
        className={cn(
          "shrink-0 text-sm font-medium tabular-nums",
          income ? "text-primary" : "text-foreground",
        )}
      >
        {income ? formatMinorIncome(amountMinor, currency) : formatMinorAbs(amountMinor, currency)}
      </p>
    </div>
  );
}
