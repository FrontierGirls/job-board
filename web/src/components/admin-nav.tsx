"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/admin", label: "Overview", exact: true },
  { href: "/admin/review", label: "Review queue" },
  { href: "/admin/jobs", label: "All jobs" },
  { href: "/admin/sources", label: "Sources" },
  { href: "/admin/runs", label: "Discovery runs" },
  { href: "/admin/users", label: "People" },
  { href: "/admin/settings", label: "Settings" },
];

export function AdminNav({ pending }: { pending: number }) {
  const path = usePathname();
  return (
    <nav aria-label="Admin" className="-mx-1 mb-6 flex gap-1 overflow-x-auto border-b border-line pb-px text-sm">
      {LINKS.map((l) => {
        const active = l.exact ? path === l.href : path === l.href || path.startsWith(`${l.href}/`);
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={active ? "page" : undefined}
            className={`whitespace-nowrap border-b-2 px-3 py-2 font-medium ${active ? "border-brand text-brand" : "border-transparent text-ink-muted hover:text-ink"}`}
          >
            {l.label}
            {l.href === "/admin/review" && pending > 0 ? (
              <span className="ml-1.5 rounded-full bg-warn-soft px-1.5 py-0.5 text-xs text-warn">{pending}</span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
