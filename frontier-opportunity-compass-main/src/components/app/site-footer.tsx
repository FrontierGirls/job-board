import { Link } from "@tanstack/react-router";

import { useContactInfo } from "@/lib/contact";

const linkClass =
  "rounded px-1 py-2 underline-offset-4 hover:text-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink active:opacity-70";

/** Help, Privacy and Contact on every page. */
export function SiteFooter() {
  const contact = useContactInfo();
  return (
    <footer className="border-t border-border/70">
      <nav
        aria-label="Help and information"
        className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-5 gap-y-1 px-4 py-5 text-sm text-muted-foreground sm:px-6"
      >
        <span className="mr-auto">Frontier Jobs · Women into Frontier Tech</span>
        <Link to="/help" className={linkClass}>
          Help and support
        </Link>
        <Link to="/privacy" className={linkClass}>
          Privacy
        </Link>
        {contact.data?.email ? (
          <a href={`mailto:${contact.data.email}`} className={linkClass}>
            Contact us
          </a>
        ) : (
          <Link to="/help" hash="contact" className={linkClass}>
            Contact us
          </Link>
        )}
      </nav>
    </footer>
  );
}
