"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { RiArrowLeftSLine, RiCloseLine } from "@remixicon/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api, type Account, type Book } from "@/lib/api";
import { formatShortDate } from "@/lib/dates";
import { accountPath, indexAccounts, isFunding, postingAccounts } from "@/lib/journal-view";
import { formatMinor, formatMinorAbs, formatMinorOutflow, parseMajorToMinor } from "@/lib/money";
import { cn } from "@/lib/utils";

type Kind = "gasto" | "ingreso" | "transferencia";

type DraftLine = {
  id: string;
  amountMinor: number;
  concept: string;
  accountId: string;
};

const selectClass =
  "h-10 w-full rounded-none border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/50";

function todayIso() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function parsePositiveMinor(raw: string) {
  const minor = parseMajorToMinor(raw.replace(/[^\d,.-]/g, ""));
  if (minor <= 0) throw new Error("Importe no válido");
  return minor;
}

export default function NewJournalPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [book, setBook] = useState<Book | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [kind, setKind] = useState<Kind>("gasto");
  const [step, setStep] = useState<1 | 2>(1);
  const [description, setDescription] = useState("");
  const [date, setDate] = useState(todayIso);
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [amount, setAmount] = useState("");
  const [lineConcept, setLineConcept] = useState("");
  const [lineAccount, setLineAccount] = useState("");
  const [paymentId, setPaymentId] = useState("");
  const [fromId, setFromId] = useState("");
  const [toId, setToId] = useState("");
  const [transferAmount, setTransferAmount] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    Promise.all([
      api<Book>(`/api/books/${id}`),
      api<{ accounts: Account[] }>(`/api/books/${id}/accounts`),
    ])
      .then(([nextBook, payload]) => {
        const nextAccounts = postingAccounts(payload.accounts);
        const funding = nextAccounts.filter((account) => isFunding(account));
        setBook(nextBook);
        setAccounts(nextAccounts);
        setFromId((current) => current || funding[0]?.id || "");
        setToId((current) => current || funding[1]?.id || funding[0]?.id || "");
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : "No se pudo preparar el asiento");
      });
  }, [id]);

  const byId = useMemo(() => indexAccounts(accounts), [accounts]);
  const currency = book?.base_currency ?? "EUR";
  const categoryAccounts = accounts.filter((account) =>
    kind === "ingreso" ? account.root_type === "income" : account.root_type === "expense",
  );
  const fundingAccounts = accounts.filter((account) => isFunding(account));
  const totalMinor = lines.reduce((sum, line) => sum + line.amountMinor, 0);
  const payment = fundingAccounts.find((account) => account.id === paymentId);

  function close() {
    router.push(`/books/${id}/journals`);
  }

  function changeKind(next: Kind) {
    setKind(next);
    setStep(1);
    setDescription("");
    setLines([]);
    setAmount("");
    setLineConcept("");
    setLineAccount("");
    setPaymentId("");
    setTransferAmount("");
    setError("");
  }

  function addLine() {
    try {
      const amountMinor = parsePositiveMinor(amount);
      if (!lineConcept.trim() || !lineAccount) {
        setError("Completa importe, concepto y cuenta");
        return false;
      }
      setLines((current) => [
        ...current,
        {
          id: crypto.randomUUID(),
          amountMinor,
          concept: lineConcept.trim(),
          accountId: lineAccount,
        },
      ]);
      setAmount("");
      setLineConcept("");
      setLineAccount("");
      setError("");
      return true;
    } catch {
      setError("Importe no válido");
      return false;
    }
  }

  function collectedLines() {
    if (!amount.trim() && !lineConcept.trim() && !lineAccount) return lines;
    const amountMinor = parsePositiveMinor(amount);
    if (!lineConcept.trim() || !lineAccount) {
      throw new Error("Completa la línea pendiente");
    }
    return [
      ...lines,
      {
        id: "draft",
        amountMinor,
        concept: lineConcept.trim(),
        accountId: lineAccount,
      },
    ];
  }

  function goNext() {
    try {
      if (!description.trim()) {
        setError("Escribe el concepto");
        return;
      }
      const nextLines = collectedLines();
      if (nextLines.length === 0) {
        setError("Añade al menos una línea");
        return;
      }
      setLines(nextLines);
      setAmount("");
      setLineConcept("");
      setLineAccount("");
      setError("");
      setStep(2);
      if (!paymentId && fundingAccounts[0]) setPaymentId(fundingAccounts[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Revisa las líneas");
    }
  }

  async function savePostings(
    postings: { account_id: string; amount_minor: number }[],
  ) {
    setSaving(true);
    setError("");
    try {
      await api(`/api/books/${id}/journals`, {
        method: "POST",
        body: JSON.stringify({
          tx_date: date,
          description: description.trim(),
          status: "posted",
          postings: postings.map((posting) => ({
            ...posting,
            currency,
          })),
        }),
      });
      router.push(`/books/${id}/journals`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo asentar");
      setSaving(false);
    }
  }

  async function saveFlow(event: FormEvent) {
    event.preventDefault();
    if (!paymentId || lines.length === 0) {
      setError("Elige la cuenta");
      return;
    }
    const signed = kind === "ingreso" ? -1 : 1;
    await savePostings([
      ...lines.map((line) => ({
        account_id: line.accountId,
        amount_minor: signed * line.amountMinor,
      })),
      {
        account_id: paymentId,
        amount_minor: kind === "ingreso" ? totalMinor : -totalMinor,
      },
    ]);
  }

  async function saveTransfer(event: FormEvent) {
    event.preventDefault();
    try {
      const amountMinor = parsePositiveMinor(transferAmount);
      if (!description.trim() || !fromId || !toId) {
        setError("Completa importe, cuentas y concepto");
        return;
      }
      if (fromId === toId) {
        setError("El origen y el destino tienen que ser distintos");
        return;
      }
      await savePostings([
        { account_id: fromId, amount_minor: -amountMinor },
        { account_id: toId, amount_minor: amountMinor },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Importe no válido");
    }
  }

  const showSteps = kind !== "transferencia";

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="flex items-center justify-between px-4 pt-4">
        <div className="flex items-baseline gap-2">
          <h1 className="text-lg font-semibold">Nuevo asiento</h1>
          {showSteps ? (
            <span className="text-sm text-muted-foreground">{step} de 2</span>
          ) : null}
        </div>
        <button type="button" aria-label="Cerrar" onClick={close} className="p-1 text-muted-foreground">
          <RiCloseLine className="size-5" />
        </button>
      </header>

      <div className="px-4 pt-3">
        <Tabs
          value={kind}
          onValueChange={(value) => {
            if (value === "gasto" || value === "ingreso" || value === "transferencia") {
              changeKind(value);
            }
          }}
        >
          <TabsList className="grid h-10 w-full grid-cols-3">
            <TabsTrigger value="gasto" className="text-sm">
              Gasto
            </TabsTrigger>
            <TabsTrigger value="ingreso" className="text-sm">
              Ingreso
            </TabsTrigger>
            <TabsTrigger value="transferencia" className="text-sm">
              Transferencia
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {kind === "transferencia" ? (
        <form onSubmit={saveTransfer} className="flex flex-1 flex-col px-4 pt-4">
          <label className="text-sm text-muted-foreground">
            Importe
            <Input
              className="mt-1 h-10 text-sm"
              inputMode="decimal"
              placeholder="0,00 €"
              value={transferAmount}
              onChange={(e) => setTransferAmount(e.target.value)}
            />
          </label>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <label className="text-sm text-muted-foreground">
              Desde
              <select className={cn(selectClass, "mt-1")} value={fromId} onChange={(e) => setFromId(e.target.value)}>
                <option value="">Seleccionar…</option>
                {fundingAccounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm text-muted-foreground">
              Hacia
              <select className={cn(selectClass, "mt-1")} value={toId} onChange={(e) => setToId(e.target.value)}>
                <option value="">Seleccionar…</option>
                {fundingAccounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="mt-3 grid grid-cols-[1fr_9.5rem] gap-3">
            <label className="text-sm text-muted-foreground">
              Concepto
              <Input
                className="mt-1 h-10 text-sm"
                placeholder="Ej. Ahorro mensual"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </label>
            <label className="text-sm text-muted-foreground">
              Fecha
              <Input
                className="mt-1 h-10 text-sm"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </label>
          </div>
          {error ? <p className="mt-3 text-sm text-destructive">{error}</p> : null}
          <div className="mt-auto py-4">
            <Button type="submit" className="h-11 w-full bg-foreground text-sm text-background hover:bg-foreground/90" disabled={saving}>
              Guardar
            </Button>
          </div>
        </form>
      ) : step === 1 ? (
        <div className="flex flex-1 flex-col px-4 pt-4">
          <div className="grid grid-cols-[1fr_9.5rem] gap-3">
            <label className="text-sm text-muted-foreground">
              Concepto
              <Input
                className="mt-1 h-10 text-sm"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </label>
            <label className="text-sm text-muted-foreground">
              Fecha
              <Input
                className="mt-1 h-10 text-sm"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </label>
          </div>

          <ul className="mt-4 space-y-3">
            {lines.map((line) => (
              <li key={line.id} className="flex items-start gap-3">
                <p className="w-16 shrink-0 text-sm tabular-nums">{formatMinorAbs(line.amountMinor, currency)}</p>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm">{line.concept}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {accountPath(line.accountId, byId)}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Quitar línea"
                  className="text-muted-foreground"
                  onClick={() => setLines((current) => current.filter((item) => item.id !== line.id))}
                >
                  <RiCloseLine className="size-4" />
                </button>
              </li>
            ))}
          </ul>

          <div className="mt-4 space-y-3 border p-3">
            <div className="grid grid-cols-[7.5rem_1fr] gap-3">
              <label className="text-sm text-muted-foreground">
                Importe
                <Input
                  className="mt-1 h-10 text-sm"
                  inputMode="decimal"
                  placeholder="0,00 €"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </label>
              <label className="text-sm text-muted-foreground">
                Concepto
                <Input
                  className="mt-1 h-10 text-sm"
                  placeholder="Ej. 2 cervezas"
                  value={lineConcept}
                  onChange={(e) => setLineConcept(e.target.value)}
                />
              </label>
            </div>
            <label className="block text-sm text-muted-foreground">
              {kind === "ingreso" ? "Cuenta de ingreso" : "Cuenta de gasto"}
              <select
                className={cn(selectClass, "mt-1")}
                value={lineAccount}
                onChange={(e) => setLineAccount(e.target.value)}
              >
                <option value="">Seleccionar…</option>
                {categoryAccounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {accountPath(account.id, byId)}
                  </option>
                ))}
              </select>
            </label>
            <Button type="button" variant="secondary" className="h-10 w-full text-sm" onClick={addLine}>
              + Añadir línea
            </Button>
          </div>

          {error ? <p className="mt-3 text-sm text-destructive">{error}</p> : null}

          <div className="mt-auto border-t py-3">
            <div className="mb-3 flex items-baseline justify-between">
              <p className="text-sm text-muted-foreground">Total</p>
              <p className="text-base font-semibold tabular-nums">{formatMinor(totalMinor, currency)}</p>
            </div>
            <Button
              type="button"
              className="h-11 w-full bg-foreground text-sm text-background hover:bg-foreground/90"
              onClick={goNext}
            >
              Siguiente
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={saveFlow} className="flex flex-1 flex-col px-4 pt-4">
          <div className="mb-4 flex items-center justify-between gap-3">
            <button
              type="button"
              className="flex items-center gap-1 text-sm text-muted-foreground"
              onClick={() => {
                setStep(1);
                setError("");
              }}
            >
              <RiArrowLeftSLine className="size-4" />
              {description} · {formatShortDate(date)}
            </button>
            <p className="text-base font-semibold tabular-nums">{formatMinor(totalMinor, currency)}</p>
          </div>

          <p className="mb-2 text-sm font-medium">
            {kind === "ingreso" ? "¿En qué cuenta lo has cobrado?" : "¿Desde qué cuenta lo has pagado?"}
          </p>
          <div className="divide-y border">
            {fundingAccounts.map((account) => (
              <label key={account.id} className="flex items-center justify-between px-3 py-3 text-sm">
                {account.name}
                <input
                  type="radio"
                  name="payment"
                  checked={paymentId === account.id}
                  onChange={() => setPaymentId(account.id)}
                />
              </label>
            ))}
          </div>

          <ul className="mt-4 space-y-1.5 text-sm text-muted-foreground">
            {lines.map((line) => (
              <li key={line.id} className="flex gap-4">
                <span className="w-16 tabular-nums">{formatMinorAbs(line.amountMinor, currency)}</span>
                <span>{line.concept}</span>
              </li>
            ))}
            {payment ? (
              <li className="flex gap-4">
                <span className="w-16 tabular-nums">
                  {kind === "ingreso"
                    ? formatMinorAbs(totalMinor, currency)
                    : formatMinorOutflow(totalMinor, currency)}
                </span>
                <span>{payment.name}</span>
              </li>
            ) : null}
          </ul>

          {error ? <p className="mt-3 text-sm text-destructive">{error}</p> : null}

          <div className="mt-auto py-4">
            <Button
              type="submit"
              className="h-11 w-full bg-foreground text-sm text-background hover:bg-foreground/90"
              disabled={saving || !paymentId}
            >
              Guardar
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
