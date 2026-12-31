"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { api, type Book } from "@/lib/api";
import { pickPrimaryBook, writeActiveBookId } from "@/lib/books";

export default function BooksPage() {
  const router = useRouter();
  const [books, setBooks] = useState<Book[] | null>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    api<{ books: Book[] }>("/api/books")
      .then((payload) => {
        if (!alive) return;
        const primary = pickPrimaryBook(payload.books);
        if (primary) {
          writeActiveBookId(primary.id);
          router.replace(`/books/${primary.id}`);
          return;
        }
        setBooks(payload.books);
      })
      .catch((err: unknown) => {
        if (alive) {
          setError(err instanceof Error ? err.message : "No se pudieron cargar los libros");
          setBooks([]);
        }
      });
    return () => {
      alive = false;
    };
  }, [router]);

  async function createBook(event: FormEvent) {
    event.preventDefault();
    setError("");
    try {
      const book = await api<Book>("/api/books", {
        method: "POST",
        body: JSON.stringify({
          name,
          base_currency: "EUR",
          fiscal_country: "ES",
        }),
      });
      writeActiveBookId(book.id);
      router.replace(`/books/${book.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo crear el libro");
    }
  }

  if (books === null) {
    return (
      <div className="mx-auto min-h-dvh max-w-lg">
        <AppHeader book={null} books={[]} />
        <p className="status">Cargando libros…</p>
      </div>
    );
  }

  return (
    <div className="mx-auto min-h-dvh max-w-lg">
      <AppHeader book={null} books={[]} />
      <p className="status">Crea el primero para abrir el diario de partida doble.</p>
      <form onSubmit={createBook} className="form">
        <label className="fr">
          <span className="k">Nombre</span>
          <input placeholder="Personal" value={name} onChange={(e) => setName(e.target.value)} required />
        </label>
        <button type="submit" className="key save" style={{ width: "calc(100% - 24px)", margin: 12 }}>
          Crear libro
        </button>
      </form>
      {error ? <p className="status err">{error}</p> : null}
    </div>
  );
}
