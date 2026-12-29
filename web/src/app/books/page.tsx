"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
      <div className="min-h-dvh bg-background">
        <AppHeader book={null} books={[]} />
        <p className="px-4 py-8 text-center text-sm text-muted-foreground">Cargando libros…</p>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-background">
      <AppHeader book={null} books={[]} />
      <main className="mx-auto max-w-lg px-4 py-8">
        <Card>
          <CardHeader>
            <CardTitle>No hay libros todavía</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="mb-4 text-sm text-muted-foreground">
              Crea el primero para abrir el diario de partida doble.
            </p>
            <form onSubmit={createBook} className="space-y-3">
              <Input
                className="h-10 text-sm"
                placeholder="Personal"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
              <Button type="submit" className="w-full">
                Crear libro
              </Button>
            </form>
            {error ? <p className="mt-3 text-sm text-destructive">{error}</p> : null}
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
