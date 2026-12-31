"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Glyph } from "@/components/Glyph";
import { api, type Account, type Balance, type Book } from "@/lib/api";
import { indexAccounts, isFunding, postingAccounts } from "@/lib/journal-view";
import { categoryLook, groupLook } from "@/lib/look";
import { formatMinorAbs, parseMajorToMinor } from "@/lib/money";
import { accountGroup, balanceOf, parentLabel } from "@/lib/wealth";

type Kind = "gasto" | "ingreso" | "transferencia";

type DraftLine = {
  id: string;
  amountMinor: number;
  concept: string;
  accountId: string;
};

function todayIso() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function displayAmount(raw: string) {
  if (!raw) return "0";
  return raw;
}

export default function NewJournalPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [book, setBook] = useState<Book | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [balances, setBalances] = useState<Balance[]>([]);
  const [kind, setKind] = useState<Kind>("gasto");
  const [split, setSplit] = useState(false);
  const [addingLine, setAddingLine] = useState(false);
  const [description, setDescription] = useState("");
  const [date, setDate] = useState(todayIso);
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [amount, setAmount] = useState("");
  const [lineConcept, setLineConcept] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [paymentId, setPaymentId] = useState("");
  const [fromId, setFromId] = useState("");
  const [toId, setToId] = useState("");
  const [picking, setPicking] = useState<"payment" | "from" | "to" | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    Promise.all([
      api<Book>(`/api/books/${id}`),
      api<{ accounts: Account[] }>(`/api/books/${id}/accounts`),
      api<{ balances: Balance[] }>(`/api/books/${id}/balances`),
    ])
      .then(([nextBook, payload, balancePayload]) => {
        const nextAccounts = payload.accounts;
        const funding = postingAccounts(nextAccounts).filter((account) => isFunding(account));
        setBook(nextBook);
        setAccounts(nextAccounts);
        setBalances(balancePayload.balances);
        setFromId((current) => current || funding[0]?.id || "");
        setToId((current) => current || funding[1]?.id || funding[0]?.id || "");
        setPaymentId((current) => current || funding[0]?.id || "");
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : "No se pudo preparar el movimiento");
      });
  }, [id]);

  const byId = useMemo(() => indexAccounts(accounts), [accounts]);
  const currency = book?.base_currency ?? "EUR";
  const posting = postingAccounts(accounts);
  const categoryAccounts = posting.filter((account) =>
    kind === "ingreso" ? account.root_type === "income" : account.root_type === "expense",
  );
  const fundingAccounts = posting.filter((account) => isFunding(account));
  const totalMinor = split
    ? lines.reduce((sum, line) => sum + line.amountMinor, 0)
    : amount
      ? parseMajorToMinor(amount.replace(",", ".").replace(/\.$/, "") || "0")
      : 0;

  function close() {
    router.push(`/books/${id}`);
  }

  function changeKind(next: Kind) {
    setKind(next);
    setSplit(false);
    setAddingLine(false);
    setLines([]);
    setAmount("");
    setLineConcept("");
    setCategoryId("");
    setError("");
  }

  function press(key: string) {
    setAmount((current) => {
      if (key === "back") return current.slice(0, -1);
      if (key === ",") {
        if (current.includes(",")) return current;
        return current ? `${current},` : "0,";
      }
      const next = `${current}${key}`.replace(/^0+(\d)/, "$1");
      const [, frac = ""] = next.split(",");
      if (frac.length > 2) return current;
      return next;
    });
  }

  function minorFromAmount() {
    const minor = parseMajorToMinor((amount || "0").replace(",", "."));
    if (minor <= 0) throw new Error("Importe no válido");
    return minor;
  }

  function addLine() {
    try {
      const amountMinor = minorFromAmount();
      if (!lineConcept.trim() || !categoryId) {
        setError("Completa importe, concepto y categoría");
        return;
      }
      setLines((current) => [
        ...current,
        { id: crypto.randomUUID(), amountMinor, concept: lineConcept.trim(), accountId: categoryId },
      ]);
      setAmount("");
      setLineConcept("");
      setAddingLine(false);
      setError("");
    } catch {
      setError("Importe no válido");
    }
  }

  async function savePostings(postings: { account_id: string; amount_minor: number }[]) {
    setSaving(true);
    setError("");
    try {
      await api(`/api/books/${id}/journals`, {
        method: "POST",
        body: JSON.stringify({
          tx_date: date,
          description: description.trim(),
          status: "posted",
          postings: postings.map((posting) => ({ ...posting, currency })),
        }),
      });
      router.push(`/books/${id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo asentar");
      setSaving(false);
    }
  }

  async function save() {
    try {
      if (!description.trim()) {
        setError("Escribe el concepto");
        return;
      }
      if (kind === "transferencia") {
        const amountMinor = minorFromAmount();
        if (!fromId || !toId || fromId === toId) {
          setError("Elige dos cuentas distintas");
          return;
        }
        await savePostings([
          { account_id: fromId, amount_minor: -amountMinor },
          { account_id: toId, amount_minor: amountMinor },
        ]);
        return;
      }
      if (!paymentId) {
        setError("Elige la cuenta");
        return;
      }
      const nextLines = split
        ? lines
        : [
            {
              id: "single",
              amountMinor: minorFromAmount(),
              concept: description.trim(),
              accountId: categoryId,
            },
          ];
      if (nextLines.length === 0 || nextLines.some((line) => !line.accountId)) {
        setError("Elige una categoría");
        return;
      }
      const total = nextLines.reduce((sum, line) => sum + line.amountMinor, 0);
      const signed = kind === "ingreso" ? -1 : 1;
      await savePostings([
        ...nextLines.map((line) => ({
          account_id: line.accountId,
          amount_minor: signed * line.amountMinor,
        })),
        {
          account_id: paymentId,
          amount_minor: kind === "ingreso" ? total : -total,
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Revisa el movimiento");
    }
  }

  const payment = fundingAccounts.find((account) => account.id === paymentId);
  const from = fundingAccounts.find((account) => account.id === fromId);
  const to = fundingAccounts.find((account) => account.id === toId);
  const shownAmount = split && !addingLine ? formatMinorAbs(totalMinor, currency).replace(" €", "").replace(/\s/g, "") : displayAmount(amount);

  return (
    <div className="sheet">
      <div className="grab" />
      <div className="sh-h">
        <button type="button" className="c" onClick={close}>
          Cancelar
        </button>
        <span className="t">Nuevo movimiento</span>
        <span />
      </div>
      <div className="seg">
        {(["gasto", "ingreso", "transferencia"] as Kind[]).map((item) => (
          <button key={item} type="button" className={kind === item ? "on" : ""} onClick={() => changeKind(item)}>
            {item === "gasto" ? "Gasto" : item === "ingreso" ? "Ingreso" : "Transferencia"}
          </button>
        ))}
      </div>

      <div className={`amtbig${split && !addingLine ? " smallamt" : ""}`}>
        <span className="n">{shownAmount}</span>
        {!split || addingLine ? <span className="cur" /> : null}
        <span className="e">€</span>
      </div>

      {kind !== "transferencia" && !split ? (
        <div className="chips">
          {categoryAccounts.map((account) => {
            const look = categoryLook(account.name);
            return (
              <button
                key={account.id}
                type="button"
                className={`chip${categoryId === account.id ? " on" : ""}`}
                style={{ ["--cc" as string]: look.color, ["--cbg" as string]: look.background }}
                onClick={() => setCategoryId(account.id)}
              >
                <span className="ci">
                  <Glyph name={look.icon} size={24} />
                </span>
                <span className="cl">{account.name}</span>
              </button>
            );
          })}
        </div>
      ) : null}

      {kind !== "transferencia" && split ? (
        <>
          <div className="lbl">Líneas</div>
          <div className="form lines" style={{ marginTop: 0 }}>
            {lines.map((line) => {
              const account = byId.get(line.accountId);
              const look = categoryLook(account?.name ?? "");
              return (
                <div key={line.id} className="lr">
                  <button
                    type="button"
                    className="minus"
                    aria-label="Quitar línea"
                    onClick={() => setLines((current) => current.filter((item) => item.id !== line.id))}
                  >
                    <Glyph name="close" size={12} />
                  </button>
                  <div className="ci" style={{ background: look.background, color: look.color }}>
                    <Glyph name={look.icon} />
                  </div>
                  <div className="lt2">
                    <div className="a">{line.concept}</div>
                    <div className="b">{account?.name}</div>
                  </div>
                  <div className="la">{formatMinorAbs(line.amountMinor, currency)}</div>
                </div>
              );
            })}
            <div className="lr">
              <button type="button" className="add" onClick={() => setAddingLine(true)}>
                <span className="pl">
                  <Glyph name="plus" size={14} />
                </span>
                Añadir línea
              </button>
            </div>
          </div>
          {addingLine ? (
            <div className="form">
              <label className="fr">
                <span className="k">Concepto</span>
                <input value={lineConcept} onChange={(e) => setLineConcept(e.target.value)} placeholder="2 cervezas" />
              </label>
              <div className="chips">
                {categoryAccounts.map((account) => {
                  const look = categoryLook(account.name);
                  return (
                    <button
                      key={account.id}
                      type="button"
                      className={`chip${categoryId === account.id ? " on" : ""}`}
                      style={{ ["--cc" as string]: look.color, ["--cbg" as string]: look.background }}
                      onClick={() => setCategoryId(account.id)}
                    >
                      <span className="ci">
                        <Glyph name={look.icon} size={24} />
                      </span>
                      <span className="cl">{account.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
        </>
      ) : null}

      {kind === "transferencia" ? (
        <div className="xfer">
          {[
            { key: "from" as const, label: "Desde", account: from },
            { key: "to" as const, label: "Hacia", account: to },
          ].map((item) => {
            const look = item.account ? groupLook(accountGroup(item.account, byId)) : groupLook("liquidez");
            return (
              <button key={item.key} type="button" className="xc" onClick={() => setPicking(item.key)}>
                <div className="k">{item.label}</div>
                <div className="ic" style={{ background: look.background, color: look.color }}>
                  <Glyph name={item.account && accountGroup(item.account, byId) === "inversiones" ? "invest" : item.account && accountGroup(item.account, byId) === "objetivos" ? "goal" : item.account && accountGroup(item.account, byId) === "deudas" ? "card" : "bank"} />
                </div>
                <div className="n">{item.account?.name ?? "Elegir"}</div>
                <div className="s">{item.account ? parentLabel(item.account, byId) : ""}</div>
                <div className="bal">{item.account ? formatMinorAbs(balanceOf(item.account.id, balances), currency) : ""}</div>
              </button>
            );
          })}
          <button
            type="button"
            className="swapbtn"
            aria-label="Intercambiar cuentas"
            onClick={() => {
              setFromId(toId);
              setToId(fromId);
            }}
          >
            <span>
              <Glyph name="transfer" size={16} />
            </span>
          </button>
        </div>
      ) : null}

      <div className="form">
        <label className="fr">
          <span className="k">Concepto</span>
          <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Concepto" />
        </label>
        {kind !== "transferencia" ? (
          <button type="button" className="fr" onClick={() => setPicking("payment")}>
            <span className="k">{kind === "ingreso" ? "Cobrado en" : "Pagado con"}</span>
            <span className="v">
              <span className="pill">
                <span className="dot" style={{ background: "var(--liq-soft)", color: "var(--liq)" }}>
                  <Glyph name="bank" size={12} />
                </span>
                {payment?.name ?? "Elegir"}
              </span>
              <Glyph name="chevron" size={13} />
            </span>
          </button>
        ) : null}
        <label className="fr">
          <span className="k">Fecha</span>
            <span className="v" style={{ position: "relative" }}>
            <span className="pill">
              <Glyph name="calendar" size={15} />
              {date === todayIso() ? "Hoy" : date}
            </span>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              style={{ position: "absolute", inset: 0, opacity: 0, width: "100%" }}
            />
          </span>
        </label>
      </div>

      {picking ? (
        <div className="form">
          {fundingAccounts.map((account) => (
            <button
              key={account.id}
              type="button"
              className="fr"
              onClick={() => {
                if (picking === "payment") setPaymentId(account.id);
                if (picking === "from") setFromId(account.id);
                if (picking === "to") setToId(account.id);
                setPicking(null);
              }}
            >
              <span className="k">{account.name}</span>
              <span className="v">{formatMinorAbs(balanceOf(account.id, balances), currency)}</span>
            </button>
          ))}
        </div>
      ) : null}

      {error ? <p className="status err">{error}</p> : null}

      <div className="pad">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9", ",", "0"].map((key) => (
          <button key={key} type="button" className="key" onClick={() => press(key)}>
            {key}
          </button>
        ))}
        <button type="button" className="key" aria-label="Borrar" onClick={() => press("back")}>
          <Glyph name="delete" size={28} />
        </button>
        {kind === "transferencia" ? (
          <span className="key fn" />
        ) : split ? (
          <button
            type="button"
            className="key fn"
            onClick={() => {
              if (addingLine) addLine();
              else {
                setSplit(false);
                setAddingLine(false);
              }
            }}
          >
            {addingLine ? "Añadir" : "Listo"}
          </button>
        ) : (
          <button
            type="button"
            className="key fn"
            onClick={() => {
              setSplit(true);
              setAddingLine(true);
              setAmount("");
            }}
          >
            Dividir
          </button>
        )}
        <button type="button" className="key save" style={{ gridColumn: "span 2" }} disabled={saving} onClick={() => void save()}>
          Guardar
        </button>
      </div>
    </div>
  );
}
