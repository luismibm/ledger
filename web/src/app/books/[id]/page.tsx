"use client";

import { useParams } from "next/navigation";
import { ChartsModule } from "@/components/ChartsModule";
import { RecentTransactionsModule } from "@/components/RecentTransactionsModule";

export default function BookHomePage() {
  const { id } = useParams<{ id: string }>();
  return (
    <div className="space-y-3">
      <ChartsModule bookId={id} />
      <RecentTransactionsModule bookId={id} />
    </div>
  );
}
