"use client";

import { FormEvent, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, type Book, type Member } from "@/lib/api";
import { createClient } from "@/lib/supabase/client";

export default function SettingsPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [book, setBook] = useState<Book | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Member["role"]>("member");
  const [error, setError] = useState("");

  async function load() {
    const [nextBook, payload] = await Promise.all([
      api<Book>(`/api/books/${id}`),
      api<{ members: Member[] }>(`/api/books/${id}/members`),
    ]);
    setBook(nextBook);
    setMembers(payload.members);
  }

  useEffect(() => {
    let alive = true;
    Promise.all([
      api<Book>(`/api/books/${id}`),
      api<{ members: Member[] }>(`/api/books/${id}/members`),
    ])
      .then(([nextBook, payload]) => {
        if (!alive) return;
        setBook(nextBook);
        setMembers(payload.members);
      })
      .catch((err: unknown) => {
        if (alive) {
          setError(err instanceof Error ? err.message : "No se pudieron cargar los ajustes");
        }
      });
    return () => {
      alive = false;
    };
  }, [id]);

  async function addMember(event: FormEvent) {
    event.preventDefault();
    try {
      await api(`/api/books/${id}/members`, {
        method: "POST",
        body: JSON.stringify({ email, role }),
      });
      setEmail("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo añadir");
    }
  }

  async function removeMember(userId: string) {
    try {
      await api(`/api/books/${id}/members/${userId}`, { method: "DELETE" });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo quitar");
    }
  }

  async function signOut() {
    await createClient().auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <h1 className="text-lg font-semibold">Ajustes</h1>
      <section className="bg-card p-3 ring-1 ring-foreground/10">
        <h2 className="font-medium">Miembros</h2>
        <ul className="mt-3 divide-y">
          {members.map((member) => (
            <li key={member.user_id} className="flex items-center justify-between gap-3 py-2">
              <div>
                <p>{member.display_name}</p>
                <p className="text-sm text-muted-foreground">
                  {member.email} · {member.role}
                </p>
              </div>
              {book?.role === "owner" ? (
                <Button variant="ghost" size="sm" onClick={() => void removeMember(member.user_id)}>
                  Quitar
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
        {book?.role === "owner" ? (
          <form onSubmit={addMember} className="mt-3 space-y-2">
            <Input
              className="h-10 text-sm"
              type="email"
              placeholder="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <select
              className="h-10 w-full rounded-none border border-input bg-card px-2.5 text-sm text-foreground"
              value={role}
              onChange={(e) => setRole(e.target.value as Member["role"])}
            >
              <option value="owner">owner</option>
              <option value="member">member</option>
              <option value="viewer">viewer</option>
            </select>
            <Button type="submit">Añadir</Button>
          </form>
        ) : null}
      </section>
      <Button variant="outline" onClick={() => void signOut()}>
        Salir
      </Button>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
    </div>
  );
}
