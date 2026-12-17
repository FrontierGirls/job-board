import { Link } from "@tanstack/react-router";
import { ArrowLeft, Mail } from "lucide-react";
import type { ReactNode } from "react";

import { FrontierLogo } from "@/components/app/brand";
import { useAuth } from "@/lib/auth";
import { useContactInfo } from "@/lib/contact";

/** Layout for public information pages (Help, Privacy): readable signed in or out. */
export function InfoPage({
  title,
  intro,
  children,
}: {
  title: string;
  intro: string;
  children: ReactNode;
}) {
  const { session } = useAuth();
  return (
    <div className="min-h-screen">
      <header className="border-b border-border/70 bg-background/90 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link
            to="/"
            className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
            aria-label="Frontier Jobs home"
          >
            <FrontierLogo className="h-7 w-auto" />
          </Link>
          <Link
            to={session ? "/jobs" : "/login"}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-full px-3 text-sm font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink active:scale-[0.97]"
          >
            <ArrowLeft className="size-4" aria-hidden />
            {session ? "Back to opportunities" : "Sign in"}
          </Link>
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className="focus:outline-none">
        <div className="mx-auto max-w-3xl px-4 pb-16 pt-10 sm:px-6 sm:pt-14">
          <h1 className="font-display text-[2rem] font-medium leading-tight tracking-[-0.03em] sm:text-[2.5rem]">
            {title}
          </h1>
          <p className="mt-3 text-base leading-[1.7] text-muted-foreground">{intro}</p>
          <div className="mt-10 space-y-10">{children}</div>
        </div>
      </main>
    </div>
  );
}

export function InfoSection({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="scroll-mt-24">
      <h2 id={id} className="font-display text-xl font-semibold tracking-[-0.02em]">
        {title}
      </h2>
      <div className="mt-3 space-y-3 text-[0.95rem] leading-[1.7] text-ink/85">{children}</div>
    </section>
  );
}

/** How to reach the programme team: the address an administrator set in Settings. */
export function ContactCard({ purpose }: { purpose: string }) {
  const contact = useContactInfo();
  const c = contact.data;
  return (
    <div className="rounded-2xl border bg-card p-5 shadow-card">
      <p className="font-semibold">{c?.name || "The Frontier team"}</p>
      {c?.email ? (
        <>
          <p className="mt-1 text-sm text-muted-foreground">{purpose}</p>
          <a
            href={`mailto:${c.email}`}
            className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-full bg-ink px-5 text-sm font-medium text-white transition-transform duration-300 ease-[var(--ease-spring)] hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 active:scale-[0.97]"
          >
            <Mail className="size-4" aria-hidden />
            Email {c.email}
          </a>
        </>
      ) : (
        <p className="mt-1 text-sm text-muted-foreground">
          {contact.isLoading
            ? "Loading contact details…"
            : "Contact the Women into Frontier Tech programme team through your usual programme channels."}
        </p>
      )}
    </div>
  );
}
