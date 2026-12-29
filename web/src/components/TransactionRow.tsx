import { formatMinorAbs, formatMinorIncome } from "@/lib/money";
import { cn } from "@/lib/utils";

export function TransactionRow({
  title,
  subtitle,
  amountMinor,
  currency,
  income,
}: {
  title: string;
  subtitle: string;
  amountMinor: number;
  currency: string;
  income: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-3 py-2.5">
      <div className="min-w-0">
        <p className="truncate text-sm font-medium">{title}</p>
        <p className="truncate text-sm text-muted-foreground">{subtitle}</p>
      </div>
      <p
        className={cn(
          "shrink-0 text-sm font-medium tabular-nums",
          income ? "text-emerald-600" : "text-muted-foreground",
        )}
      >
        {income ? formatMinorIncome(amountMinor, currency) : formatMinorAbs(amountMinor, currency)}
      </p>
    </div>
  );
}
