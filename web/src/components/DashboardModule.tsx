import type { ReactNode } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export function DashboardModule({
  title,
  meta,
  children,
}: {
  title: string;
  meta?: string;
  children: ReactNode;
}) {
  return (
    <Card className="gap-3 py-3 shadow-none">
      <CardHeader className="flex flex-row items-baseline justify-between gap-3 px-3">
        <CardTitle className="text-sm font-medium text-muted-foreground">{title}</CardTitle>
        {meta ? <p className="text-sm text-muted-foreground">{meta}</p> : null}
      </CardHeader>
      <CardContent className="px-3">{children}</CardContent>
    </Card>
  );
}
