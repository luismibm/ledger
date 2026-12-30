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
  const journal = pathname === `/books/${id}/journals`;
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

  if (editor) {
    return <div className="min-h-dvh bg-background">{children}</div>;
  }

  return (
    <div className="min-h-dvh bg-background">
      <AppHeader book={book} books={books} />
      <div className={journal ? "mx-auto max-w-lg" : "mx-auto max-w-lg px-4 py-4 pb-24"}>{children}</div>
      <FloatingAddButton bookId={id} />
    </div>
  );
}
