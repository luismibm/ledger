"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { RiAddLine } from "@remixicon/react";
import { Button } from "@/components/ui/button";

export function FloatingAddButton({ bookId }: { bookId: string }) {
  const pathname = usePathname();
  const onHome = pathname === `/books/${bookId}`;
  const onJournal = pathname === `/books/${bookId}/journals`;
  if (!onHome && !onJournal) return null;

  return (
    <Button
      size="icon-lg"
      nativeButton={false}
      className="fixed right-4 bottom-5 z-40 size-12 rounded-full bg-foreground text-background shadow-lg hover:bg-foreground/90"
      render={<Link href={`/books/${bookId}/journals/new`} aria-label="Nuevo asiento" />}
    >
      <RiAddLine className="size-6" />
    </Button>
  );
}
