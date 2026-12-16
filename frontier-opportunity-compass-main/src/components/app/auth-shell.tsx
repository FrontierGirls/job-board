import type { ReactNode } from "react";

import { BrandTitle } from "@/components/app/app-header";

/** Branded frame for the sign-in, password and invitation pages. */
export function AuthShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="bg-ink text-primary-foreground">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3 sm:px-6">
          <BrandTitle />
        </div>
        <div className="h-1 bg-brand-gradient" />
      </header>
      <main className="flex flex-1 items-start justify-center px-4 py-12 sm:py-20">
        <div className="relative w-full max-w-md overflow-hidden rounded-2xl border bg-card p-6 shadow-card sm:p-8">
          <span className="absolute inset-x-0 top-0 h-1.5 bg-aqua" />
          <h1 className="font-display text-2xl font-bold">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
          <div className="mt-6">{children}</div>
        </div>
      </main>
    </div>
  );
}

export function FormMessage({ tone, children }: { tone: "error" | "info"; children: ReactNode }) {
  return (
    <p
      role={tone === "error" ? "alert" : "status"}
      className={
        tone === "error"
          ? "rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive"
          : "rounded-xl bg-sunshine/40 px-3 py-2 text-sm"
      }
    >
      {children}
    </p>
  );
}
