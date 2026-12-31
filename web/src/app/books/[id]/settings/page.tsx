"use client";

import { FormEvent, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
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
    <div>
      <div className="sec-h">
        <span>Miembros</span>
      </div>
      <div className="grp">
        {members.map((member) => (
          <div key={member.user_id} className="r">
            <div className="tx">
              <div className="a">{member.display_name}</div>
              <div className="b">
                {member.email} · {member.role}
              </div>
            </div>
            {book?.role === "owner" ? (
              <button type="button" className="link" style={{ background: "none", border: 0 }} onClick={() => void removeMember(member.user_id)}>
                Quitar
              </button>
            ) : null}
          </div>
        ))}
      </div>

      {book?.role === "owner" ? (
        <form onSubmit={addMember} className="form" style={{ marginTop: 16 }}>
          <label className="fr">
            <span className="k">Email</span>
            <input type="email" placeholder="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>
          <label className="fr">
            <span className="k">Rol</span>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as Member["role"])}
              style={{ border: 0, background: "transparent", color: "var(--label)" }}
            >
              <option value="owner">owner</option>
              <option value="member">member</option>
              <option value="viewer">viewer</option>
            </select>
          </label>
          <button type="submit" className="key save" style={{ width: "calc(100% - 24px)", margin: 12 }}>
            Añadir
          </button>
        </form>
      ) : null}

      <div className="grp" style={{ marginTop: 16 }}>
        <button type="button" className="r" onClick={() => void signOut()}>
          <div className="tx">
            <div className="a" style={{ color: "var(--debt)" }}>
              Salir
            </div>
          </div>
        </button>
      </div>
      {error ? <p className="status err">{error}</p> : null}
    </div>
  );
}
