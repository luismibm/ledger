"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Glyph } from "@/components/Glyph";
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

function sectionPath(pathname: string) {
  if (pathname.includes("/journals")) return "/journals";
  if (pathname.includes("/accounts")) return "/accounts";
  if (pathname.includes("/settings") || pathname.includes("/members")) return "/settings";
  return "";
}

export function AppHeader({
  book,
  books,
  title,
}: {
  book: Book | null;
  books: Book[];
  title?: string;
}) {
  const pathname = usePathname();
  const router = useRouter();

  function switchBook(nextId: string) {
    if (!book || nextId === book.id) return;
    writeActiveBookId(nextId);
    router.push(`/books/${nextId}${sectionPath(pathname)}`);
  }

  return (
    <header className="nav" style={{ paddingTop: 12 }}>
      <div className="lt" style={{ fontSize: title ? 28 : 32 }}>
        {title ?? "Ledger"}
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger render={<button type="button" className="navbtn" aria-label="Menú" />}>
          <Glyph name="menu" />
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
