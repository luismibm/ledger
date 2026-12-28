"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, type Book } from "@/lib/api";
import { createClient } from "@/lib/supabase/client";

export default function BooksPage() {
  const router = useRouter();
  const [books, setBooks] = useState<Book[]>([]);
  const [name, setName] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    api<{ books: Book[] }>("/api/books")
      .then((payload) => {
        if (alive) setBooks(payload.books);
      })
      .catch((err: unknown) => {
        if (alive) {
          setError(err instanceof Error ? err.message : "No se pudieron cargar los libros");
        }
      });
    return () => {
      alive = false;
    };
  }, []);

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
      router.push(`/books/${book.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo crear el libro");
    }
  }

  async function signOut() {
    await createClient().auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  return (
    <main className="mx-auto min-h-dvh max-w-3xl px-5 py-8">
      <header className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm uppercase tracking-[0.2em] text-muted">Tus libros</p>
          <h1 className="mt-1 text-4xl">Ledger</h1>
        </div>
        <button className="text-sm text-muted underline" onClick={() => void signOut()}>
          Salir
        </button>
      </header>

      <ul className="mt-8 space-y-3">
        {books.map((book) => (
          <li key={book.id}>
            <Link
              href={`/books/${book.id}`}
              className="block rounded-2xl border border-line bg-card px-4 py-4"
            >
              <div className="flex items-baseline justify-between gap-3">
                <span className="serif text-2xl">{book.name}</span>
                <span className="text-sm text-muted">{book.role}</span>
              </div>
              <p className="mt-1 text-sm text-muted">
                {book.base_currency} · {book.fiscal_country}
              </p>
            </Link>
          </li>
        ))}
      </ul>

      <form onSubmit={createBook} className="mt-8 rounded-2xl border border-line bg-card p-4">
        <h2 className="text-xl">Nuevo libro</h2>
        <div className="mt-3 flex flex-col gap-3 sm:flex-row">
          <input
            className="flex-1 rounded-xl border border-line bg-paper px-3 py-3"
            placeholder="Casa"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
          <button className="rounded-xl bg-pine px-4 py-3 text-paper">Crear</button>
        </div>
      </form>
      {error ? <p className="mt-4 text-sm text-copper">{error}</p> : null}
    </main>
  );
}
