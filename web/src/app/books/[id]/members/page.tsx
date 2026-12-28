"use client";

import { FormEvent, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { api, type Book, type Member } from "@/lib/api";

export default function MembersPage() {
  const { id } = useParams<{ id: string }>();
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
          setError(err instanceof Error ? err.message : "No se pudieron cargar los miembros");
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

  return (
    <div>
      <h1 className="text-4xl">Miembros</h1>
      <ul className="mt-6 divide-y divide-line rounded-2xl border border-line bg-card">
        {members.map((member) => (
          <li key={member.user_id} className="flex items-center justify-between gap-3 px-4 py-3">
            <div>
              <p>{member.display_name}</p>
              <p className="text-sm text-muted">
                {member.email} · {member.role}
              </p>
            </div>
            {book?.role === "owner" ? (
              <button className="text-sm underline" onClick={() => void removeMember(member.user_id)}>
                Quitar
              </button>
            ) : null}
          </li>
        ))}
      </ul>

      {book?.role === "owner" ? (
        <form onSubmit={addMember} className="mt-6 space-y-3 rounded-2xl border border-line bg-card p-4">
          <h2 className="text-xl">Añadir</h2>
          <input
            className="w-full rounded-xl border border-line bg-paper px-3 py-3"
            type="email"
            placeholder="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <select
            className="w-full rounded-xl border border-line bg-paper px-3 py-3"
            value={role}
            onChange={(e) => setRole(e.target.value as Member["role"])}
          >
            <option value="owner">owner</option>
            <option value="member">member</option>
            <option value="viewer">viewer</option>
          </select>
          <button className="rounded-xl bg-pine px-4 py-3 text-paper">Guardar</button>
        </form>
      ) : null}
      {error ? <p className="mt-4 text-sm text-copper">{error}</p> : null}
    </div>
  );
}
