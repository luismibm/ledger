import Link from "next/link";
import { BookNav } from "@/components/BookNav";

export default async function BookLayout({
  children,
  params,
}: LayoutProps<"/books/[id]">) {
  const { id } = await params;
  return (
    <div className="mx-auto min-h-dvh max-w-5xl px-5 pb-24 pt-6 md:pb-10">
      <Link href="/books" className="text-sm text-muted underline">
        Todos los libros
      </Link>
      <div className="mt-4">
        <BookNav bookId={id} />
      </div>
      <div className="mt-6">{children}</div>
    </div>
  );
}
