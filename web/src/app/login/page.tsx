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
    const supabase = createClient();
    const action =
      mode === "in"
        ? supabase.auth.signInWithPassword({ email, password })
        : supabase.auth.signUp({ email, password });
    const { error: authError } = await action;
    setPending(false);
    if (authError) {
      setError(authError.message);
      return;
    }
    router.replace("/books");
    router.refresh();
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5 py-10">
      <p className="text-sm uppercase tracking-[0.2em] text-muted">Partida doble</p>
      <h1 className="mt-2 text-4xl">Ledger</h1>
      <p className="mt-3 text-muted">
        Entra con tu cuenta. El libro vive en la API; aquí solo se consulta y se asienta.
      </p>

      {!configured ? (
        <p className="mt-8 rounded-2xl border border-line bg-card p-4 text-sm">
          Faltan NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.
        </p>
      ) : (
        <form onSubmit={onSubmit} className="mt-8 space-y-4">
          <label className="block text-sm">
            Email
            <input
              className="mt-1 w-full rounded-xl border border-line bg-card px-3 py-3"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </label>
          <label className="block text-sm">
            Contraseña
            <input
              className="mt-1 w-full rounded-xl border border-line bg-card px-3 py-3"
              type="password"
              autoComplete={mode === "in" ? "current-password" : "new-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={6}
            />
          </label>
          {error ? <p className="text-sm text-copper">{error}</p> : null}
          <button
            className="w-full rounded-xl bg-pine px-4 py-3 text-paper disabled:opacity-60"
            disabled={pending}
          >
            {mode === "in" ? "Entrar" : "Crear cuenta"}
          </button>
        </form>
      )}

      <button
        className="mt-4 text-left text-sm text-muted underline"
        onClick={() => setMode(mode === "in" ? "up" : "in")}
        type="button"
      >
        {mode === "in" ? "No tengo cuenta" : "Ya tengo cuenta"}
      </button>
    </main>
  );
}
