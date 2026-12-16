import type { ReactNode } from "react";
import Link from "next/link";
import { Brand } from "@/components/brand";
import { requireUser } from "@/lib/auth";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();
  return (
    <>
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <Link href="/" aria-label="Frontier Jobs home"><Brand compact /></Link>
          <nav aria-label="Main" className="flex items-center gap-1 text-sm">
            <Link className="rounded-md px-3 py-2 font-medium hover:bg-canvas" href="/jobs">Job board</Link>
            {user.role === "admin" ? (
              <Link className="rounded-md px-3 py-2 font-medium hover:bg-canvas" href="/admin">Admin</Link>
            ) : null}
            <span className="mx-2 hidden h-5 w-px bg-line sm:block" aria-hidden="true" />
            <span className="hidden max-w-48 truncate text-ink-muted sm:inline" title={user.email}>
              {user.full_name || user.email}
            </span>
            <form action="/auth/signout" method="post">
              <button className="rounded-md px-3 py-2 font-medium text-brand hover:bg-canvas" type="submit">Sign out</button>
            </form>
          </nav>
        </div>
      </header>
      <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">{children}</main>
      <footer className="border-t border-line py-6 text-center text-xs text-ink-muted">
        Frontier Jobs · Women into Frontier Tech · Roles are checked by the Girls Talk team before they appear here.
      </footer>
    </>
  );
}
