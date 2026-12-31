"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Glyph } from "@/components/Glyph";

export function FloatingAddButton({ bookId }: { bookId: string }) {
  const pathname = usePathname();
  const onHome = pathname === `/books/${bookId}`;
  const onJournal = pathname === `/books/${bookId}/journals`;
  if (!onHome && !onJournal) return null;

  return (
    <Link href={`/books/${bookId}/journals/new`} className="fab" aria-label="Nuevo movimiento">
      <Glyph name="plus" size={26} />
    </Link>
  );
}
