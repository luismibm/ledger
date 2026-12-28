"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { api, type Book, type Journal } from "@/lib/api";

export default function JournalsPage() {
  const { id } = useParams<{ id: string }>();
  const [book, setBook] = useState<Book | null>(null);
  const [journals, setJournals] = useState<Journal[]>([]);
  const [error, setError] = useState("");

  async function load() {
    const [nextBook, payload] = await Promise.all([
      api<Book>(`/api/books/${id}`),
      api<{ journals: Journal[] }>(`/api/books/${id}/journals`),
    ]);
    setBook(nextBook);
    setJournals(payload.journals);
  }

  useEffect(() => {
    let alive = true;
    Promise.all([
      api<Book>(`/api/books/${id}`),
      api<{ journals: Journal[] }>(`/api/books/${id}/journals`),
    ])
      .then(([nextBook, payload]) => {
        if (!alive) return;
        setBook(nextBook);
        setJournals(payload.journals);
      })
      .catch((err: unknown) => {
        if (alive) {
          setError(err instanceof Error ? err.message : "No se pudieron cargar los asientos");
        }
      });
    return () => {
      alive = false;
    };
  }, [id]);

  async function transition(journalId: string, action: "post" | "reconcile") {
    try {
      await api(`/api/books/${id}/journals/${journalId}/${action}`, { method: "POST" });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo actualizar el asiento");
    }
  }

  const canPost = book?.role === "owner" || book?.role === "member";

  return (
    <div>
      <div className="flex items-end justify-between gap-3">
        <h1 className="text-4xl">Asientos</h1>
        {canPost ? (
          <Link href={`/books/${id}/journals/new`} className="rounded-xl bg-pine px-4 py-2 text-paper">
            Asentar
          </Link>
        ) : null}
      </div>
      <ul className="mt-6 space-y-3">
        {journals.map((journal) => (
          <li key={journal.id} className="rounded-2xl border border-line bg-card p-4">
            <div className="flex items-baseline justify-between gap-3">
              <p className="serif text-xl">{journal.description}</p>
              <span className="text-sm text-muted">{journal.status}</span>
            </div>
            <p className="mt-1 text-sm text-muted">{journal.tx_date}</p>
            {canPost && journal.status === "pending" ? (
              <button className="mt-3 text-sm underline" onClick={() => void transition(journal.id, "post")}>
                Contabilizar
              </button>
            ) : null}
            {canPost && journal.status === "posted" ? (
              <button className="mt-3 text-sm underline" onClick={() => void transition(journal.id, "reconcile")}>
                Conciliar
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      {error ? <p className="mt-4 text-sm text-copper">{error}</p> : null}
    </div>
  );
}
