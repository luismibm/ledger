"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function FloatingAddButton({ bookId }: { bookId: string }) {
  const pathname = usePathname();
  const onHome = pathname === `/books/${bookId}`;
  const onJournal = pathname === `/books/${bookId}/journals`;
  if (!onHome && !onJournal) return null;

  return (
    <div className="fab">
      <Link href={`/books/${bookId}/journals/new`} className="btn" data-tone="primary">
        + Nuevo asiento
      </Link>
    </div>
  );
}
