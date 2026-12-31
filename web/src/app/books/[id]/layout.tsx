"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useParams, usePathname } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { FloatingAddButton } from "@/components/FloatingAddButton";
import { api, type Book } from "@/lib/api";
import { writeActiveBookId } from "@/lib/books";

export default function BookLayout({ children }: { children: ReactNode }) {
  const { id } = useParams<{ id: string }>();
  const pathname = usePathname();
  const editor = pathname.endsWith("/journals/new");
  const home = pathname === `/books/${id}`;
  const detail = /\/accounts\/[^/]+$/.test(pathname);
  const [book, setBook] = useState<Book | null>(null);
  const [books, setBooks] = useState<Book[]>([]);

  useEffect(() => {
    let alive = true;
    Promise.all([api<Book>(`/api/books/${id}`), api<{ books: Book[] }>("/api/books")])
      .then(([nextBook, payload]) => {
        if (!alive) return;
        setBook(nextBook);
        setBooks(payload.books);
        writeActiveBookId(nextBook.id);
      })
      .catch(() => {
        if (alive) setBook(null);
      });
    return () => {
      alive = false;
    };
  }, [id]);

  if (editor || home || detail) {
    return (
      <div className="mx-auto min-h-dvh max-w-lg bg-background">
        {children}
        {!editor && !detail ? <FloatingAddButton bookId={id} /> : null}
      </div>
    );
  }

  const title = pathname.includes("/journals")
    ? "Diario"
    : pathname.includes("/accounts")
      ? "Cuentas"
      : "Ajustes";

  return (
    <div className="mx-auto min-h-dvh max-w-lg bg-background">
      <AppHeader book={book} books={books} title={title} />
      <div className="page">{children}</div>
      <FloatingAddButton bookId={id} />
    </div>
  );
}
