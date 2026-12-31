export function formatMinor(amount: number, currency = "EUR") {
  return new Intl.NumberFormat("es-ES", {
    style: "currency",
    currency,
  })
    .format(amount / 100)
    .replace(/\u00a0/g, " ");
}

export function formatMinorAbs(amount: number, currency = "EUR") {
  return formatMinor(Math.abs(amount), currency);
}

export function formatMinorIncome(amount: number, currency = "EUR") {
  return `+${formatMinorAbs(amount, currency)}`;
}

export function formatMinorOutflow(amount: number, currency = "EUR") {
  return `−${formatMinorAbs(amount, currency)}`;
}

export function splitMinor(amount: number, currency = "EUR") {
  const formatted = formatMinorAbs(amount, currency);
  const match = formatted.match(/^(.*?)(,\d{2}.*)$/);
  if (!match) return { whole: formatted, rest: "" };
  return { whole: match[1], rest: match[2] };
}

export function parseMajorToMinor(raw: string) {
  const normalized = raw.trim().replace(",", ".").replace(/\.$/, "");
  if (!/^-?\d+(\.\d{1,2})?$/.test(normalized)) {
    throw new Error("Importe no válido");
  }
  const negative = normalized.startsWith("-");
  const [whole, frac = ""] = normalized.replace("-", "").split(".");
  const minor = Number(whole) * 100 + Number((frac + "00").slice(0, 2));
  return negative ? -minor : minor;
}
