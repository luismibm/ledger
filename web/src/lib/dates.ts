const MONTHS = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];

export function monthKey(txDate: string) {
  return txDate.slice(0, 7);
}

export function currentMonthKey(today = new Date()) {
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;
}

export function shiftMonth(month: string, delta: number) {
  const [year, mon] = month.split("-").map(Number);
  const date = new Date(year, mon - 1 + delta, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export function formatMonthTitle(month: string) {
  const [year, mon] = month.split("-").map(Number);
  return `${MONTHS[mon - 1] ?? month} ${year}`;
}

export function monthStart(month: string) {
  return `${month}-01`;
}

export function monthEnd(month: string) {
  const [year, mon] = month.split("-").map(Number);
  const last = new Date(year, mon, 0).getDate();
  return `${month}-${String(last).padStart(2, "0")}`;
}

function parseDate(txDate: string) {
  const [year, month, day] = txDate.split("-").map(Number);
  return new Date(year, month - 1, day);
}

export function formatJournalDate(txDate: string) {
  return new Intl.DateTimeFormat("es-ES", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(parseDate(txDate));
}

export function formatShortDate(txDate: string) {
  return new Intl.DateTimeFormat("es-ES", {
    day: "numeric",
    month: "short",
  }).format(parseDate(txDate));
}

export function formatDayHeading(txDate: string) {
  const weekday = new Intl.DateTimeFormat("es-ES", { weekday: "long" }).format(parseDate(txDate));
  return `${formatShortDate(txDate)}, ${weekday}`;
}
