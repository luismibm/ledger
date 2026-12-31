"use client";

import { FormEvent, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { api, type Book, type IndexaKey, type Member } from "@/lib/api";
import { createClient } from "@/lib/supabase/client";

export default function SettingsPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [book, setBook] = useState<Book | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Member["role"]>("member");
  const [error, setError] = useState("");
  const [indexaKey, setIndexaKey] = useState<IndexaKey | null>(null);
  const [apiKey, setApiKey] = useState("");

  async function load() {
    const nextBook = await api<Book>(`/api/books/${id}`);
    const payload = await api<{ members: Member[] }>(`/api/books/${id}/members`);
    setBook(nextBook);
    setMembers(payload.members);
    if (nextBook.role === "owner") {
      setIndexaKey(await api<IndexaKey>(`/api/books/${id}/indexa-key`));
    } else {
      setIndexaKey(null);
    }
  }

  useEffect(() => {
    let alive = true;
    api<Book>(`/api/books/${id}`)
      .then(async (nextBook) => {
        const payload = await api<{ members: Member[] }>(`/api/books/${id}/members`);
        const nextKey =
          nextBook.role === "owner" ? await api<IndexaKey>(`/api/books/${id}/indexa-key`) : null;
        if (!alive) return;
        setBook(nextBook);
        setMembers(payload.members);
        setIndexaKey(nextKey);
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

  async function saveIndexaKey(event: FormEvent) {
    event.preventDefault();
    try {
      const saved = await api<IndexaKey>(`/api/books/${id}/indexa-key`, {
        method: "PUT",
        body: JSON.stringify({ api_key: apiKey }),
      });
      setApiKey("");
      setIndexaKey(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar la clave");
    }
  }

  async function deleteIndexaKey() {
    try {
      await api(`/api/books/${id}/indexa-key`, { method: "DELETE" });
      setApiKey("");
      setIndexaKey({ provider: "indexa", configured: false });
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo borrar la clave");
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
        <>
          <div className="sec-h" style={{ marginTop: 16 }}>
            <span>Indexa</span>
          </div>
          {indexaKey?.configured ? (
            <div className="grp">
              <div className="r">
                <div className="tx">
                  <div className="a">{indexaKey.prefix}…</div>
                  <div className="b">
                    Guardada {indexaKey.created_at ? new Date(indexaKey.created_at).toLocaleString("es-ES") : ""}
                    {indexaKey.rotated_at ? ` · rotada ${new Date(indexaKey.rotated_at).toLocaleString("es-ES")}` : ""}
                  </div>
                </div>
                <button type="button" className="link" style={{ background: "none", border: 0 }} onClick={() => void deleteIndexaKey()}>
                  Borrar
                </button>
              </div>
            </div>
          ) : (
            <p className="status">Este libro aún no tiene clave de Indexa.</p>
          )}
          <form onSubmit={saveIndexaKey} className="form" autoComplete="off">
            <label className="fr">
              <span className="k">Clave API</span>
              <input
                type="password"
                autoComplete="new-password"
                placeholder={indexaKey?.configured ? "nueva clave" : "pegar clave"}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                required
              />
            </label>
            <button type="submit" className="key save" style={{ width: "calc(100% - 24px)", margin: 12 }}>
              {indexaKey?.configured ? "Rotar" : "Guardar"}
            </button>
          </form>
        </>
      ) : null}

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
