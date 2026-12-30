"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Book } from "@/lib/api";
import { writeActiveBookId } from "@/lib/books";

const sections = [
  { href: "", label: "Inicio" },
  { href: "/journals", label: "Diario" },
  { href: "/accounts", label: "Cuentas" },
  { href: "/settings", label: "Ajustes" },
];

function currentSection(pathname: string, bookId: string) {
  const base = `/books/${bookId}`;
  if (pathname.startsWith(`${base}/journals`)) return "Diario";
  if (pathname.startsWith(`${base}/accounts`)) return "Cuentas";
  if (pathname.startsWith(`${base}/settings`) || pathname.startsWith(`${base}/members`)) {
    return "Ajustes";
  }
  return "Inicio";
}

function sectionPath(pathname: string) {
  if (pathname.includes("/journals")) return "/journals";
  if (pathname.includes("/accounts")) return "/accounts";
  if (pathname.includes("/settings") || pathname.includes("/members")) return "/settings";
  return "";
}

export function AppHeader({
  book,
  books,
}: {
  book: Book | null;
  books: Book[];
}) {
  const pathname = usePathname();
  const router = useRouter();
  const section = book ? currentSection(pathname, book.id) : "Inicio";

  function switchBook(nextId: string) {
    if (!book || nextId === book.id) return;
    writeActiveBookId(nextId);
    router.push(`/books/${nextId}${sectionPath(pathname)}`);
  }

  return (
    <header className="ph-top">
      <div>
        <Link href={book ? `/books/${book.id}` : "/books"} className="w">
          Ledger
        </Link>
        {book ? <span className="b">{book.name}</span> : null}
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger render={<button type="button" className="sec" />}>
          {section}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52 min-w-52">
          <DropdownMenuGroup>
            {sections.map((item) => (
              <DropdownMenuItem
                key={item.label}
                render={book ? <Link href={`/books/${book.id}${item.href}`} /> : undefined}
                disabled={!book}
              >
                {item.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuLabel>Libro</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={book?.id ?? ""} onValueChange={switchBook}>
              {books.map((item) => (
                <DropdownMenuRadioItem key={item.id} value={item.id}>
                  {item.name}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </header>
  );
}
