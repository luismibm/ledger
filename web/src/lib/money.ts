export function formatMinor(amount: number, currency = "EUR") {
  return new Intl.NumberFormat("es-ES", {
    style: "currency",
    currency,
  }).format(amount / 100);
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

export function parseMajorToMinor(raw: string) {
  const normalized = raw.trim().replace(",", ".");
  if (!/^-?\d+(\.\d{1,2})?$/.test(normalized)) {
    throw new Error("Importe no válido");
  }
  const negative = normalized.startsWith("-");
  const [whole, frac = ""] = normalized.replace("-", "").split(".");
  const minor = Number(whole) * 100 + Number((frac + "00").slice(0, 2));
  return negative ? -minor : minor;
}
