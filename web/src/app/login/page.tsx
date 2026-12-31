"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<"in" | "up">("in");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const configured = isSupabaseConfigured();

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      const supabase = createClient();
      const action =
        mode === "in"
          ? supabase.auth.signInWithPassword({ email, password })
          : supabase.auth.signUp({ email, password });
      const { error: authError } = await action;
      if (authError) {
        setError(authError.message);
        return;
      }
      router.replace("/books");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo iniciar sesión");
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5 py-10">
      <p className="text-sm text-muted-foreground">Partida doble</p>
      <h1 className="lt mt-2">Ledger</h1>
      <p className="mt-3 text-muted-foreground">
        Entra con tu cuenta. El libro vive en la API; aquí solo se consulta y se asienta.
      </p>

      {!configured ? (
        <p className="status err">Faltan NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.</p>
      ) : (
        <form onSubmit={onSubmit} className="form" style={{ marginTop: 28 }}>
          <label className="fr">
            <span className="k">Email</span>
            <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>
          <label className="fr">
            <span className="k">Contraseña</span>
            <input
              type="password"
              autoComplete={mode === "in" ? "current-password" : "new-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={6}
            />
          </label>
          {error ? <p className="status err">{error}</p> : null}
          <button type="submit" className="key save" style={{ width: "calc(100% - 24px)", margin: 12 }} disabled={pending}>
            {mode === "in" ? "Entrar" : "Crear cuenta"}
          </button>
        </form>
      )}

      <button className="link" style={{ marginTop: 16, background: "none", border: 0, textAlign: "left" }} onClick={() => setMode(mode === "in" ? "up" : "in")} type="button">
        {mode === "in" ? "No tengo cuenta" : "Ya tengo cuenta"}
      </button>
    </main>
  );
}
