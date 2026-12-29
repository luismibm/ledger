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
      <div className="flex min-h-36 items-center justify-center border border-dashed text-sm text-muted-foreground">
        Aquí irán las gráficas
      </div>
    </DashboardModule>
  );
}
