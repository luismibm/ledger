"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
      <h1 className="mt-2 text-3xl font-semibold">Ledger</h1>
      <p className="mt-3 text-muted-foreground">
        Entra con tu cuenta. El libro vive en la API; aquí solo se consulta y se asienta.
      </p>

      {!configured ? (
        <p className="mt-8 bg-card p-4 text-sm ring-1 ring-foreground/10">
          Faltan NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.
        </p>
      ) : (
        <form onSubmit={onSubmit} className="mt-8 space-y-4">
          <label className="block text-sm">
            Email
            <Input
              className="mt-1 h-10 text-sm"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </label>
          <label className="block text-sm">
            Contraseña
            <Input
              className="mt-1 h-10 text-sm"
              type="password"
              autoComplete={mode === "in" ? "current-password" : "new-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={6}
            />
          </label>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <Button type="submit" className="w-full" disabled={pending}>
            {mode === "in" ? "Entrar" : "Crear cuenta"}
          </Button>
        </form>
      )}

      <button
        className="mt-4 text-left text-sm text-muted-foreground underline"
        onClick={() => setMode(mode === "in" ? "up" : "in")}
        type="button"
      >
        {mode === "in" ? "No tengo cuenta" : "Ya tengo cuenta"}
      </button>
    </main>
  );
}
