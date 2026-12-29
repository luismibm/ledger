"use client";

import { useEffect, useState } from "react";
import { DashboardModule } from "@/components/DashboardModule";
import { api, type Journal } from "@/lib/api";
import { currentMonthKey, formatMonthTitle } from "@/lib/dates";
import { defaultMonth } from "@/lib/journal-view";

export function ChartsModule({ bookId }: { bookId: string }) {
  const [month, setMonth] = useState(currentMonthKey());

  useEffect(() => {
    let alive = true;
    api<{ journals: Journal[] }>(`/api/books/${bookId}/journals`)
      .then((payload) => {
        if (alive) setMonth(defaultMonth(payload.journals));
      })
      .catch(() => {
        if (alive) setMonth(currentMonthKey());
      });
    return () => {
      alive = false;
    };
  }, [bookId]);

  return (
    <DashboardModule title="Gráficas" meta={formatMonthTitle(month)}>
      <div className="flex min-h-36 items-end justify-center gap-2 border border-dashed border-primary/30 bg-muted/40 px-4 pb-4 pt-8">
        <span className="h-10 w-5 bg-chart-1" />
        <span className="h-16 w-5 bg-chart-2" />
        <span className="h-12 w-5 bg-chart-3" />
        <span className="h-20 w-5 bg-chart-4" />
        <span className="h-14 w-5 bg-chart-5" />
        <span className="sr-only">Aquí irán las gráficas</span>
      </div>
      <p className="mt-2 text-center text-sm text-muted-foreground">Aquí irán las gráficas</p>
    </DashboardModule>
  );
}
