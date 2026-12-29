import type { Book } from "@/lib/api";

export const ACTIVE_BOOK_KEY = "ledger.activeBookId";

export function readActiveBookId() {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(ACTIVE_BOOK_KEY);
}

export function writeActiveBookId(id: string) {
  window.localStorage.setItem(ACTIVE_BOOK_KEY, id);
}

export function pickPrimaryBook(books: Book[], storedId = readActiveBookId()) {
  if (books.length === 0) return null;
  return books.find((book) => book.id === storedId) ?? books[0];
}
