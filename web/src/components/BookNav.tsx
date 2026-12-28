"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const links = [
  { href: "", label: "Resumen" },
  { href: "/accounts", label: "Cuentas" },
  { href: "/journals", label: "Asientos" },
  { href: "/members", label: "Miembros" },
];

export function BookNav({ bookId }: { bookId: string }) {
  const pathname = usePathname();
  return (
    <nav className="fixed inset-x-0 bottom-0 border-t border-line bg-card/95 px-2 py-2 backdrop-blur md:static md:border-0 md:bg-transparent md:px-0">
      <ul className="mx-auto flex max-w-5xl justify-around gap-1 md:justify-start md:gap-2">
        {links.map((link) => {
          const href = `/books/${bookId}${link.href}`;
          const active = pathname === href;
          return (
            <li key={href}>
              <Link
                href={href}
                className={`block rounded-full px-3 py-2 text-sm ${
                  active ? "bg-pine text-paper" : "text-muted"
                }`}
              >
                {link.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
