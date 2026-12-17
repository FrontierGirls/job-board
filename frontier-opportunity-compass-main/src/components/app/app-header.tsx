import { Link, useNavigate } from "@tanstack/react-router";
import { ChevronDown, LifeBuoy, LogOut, Settings2, UserRound } from "lucide-react";

import { FrontierLogo } from "@/components/app/brand";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAuth } from "@/lib/auth";
import { companyTone } from "@/lib/jobs";
import { initials } from "@/lib/names";
import { cn } from "@/lib/utils";

/** The app's name block on dark surfaces (used by the password pages). */
export function BrandTitle() {
  return (
    <div>
      <FrontierLogo tone="light" />
      <p className="mt-1.5 hidden text-xs text-primary-foreground/60 sm:block">
        Women into Frontier Tech Fellowship
      </p>
    </div>
  );
}

export type FellowTab = "roles" | "saved" | "applied";

const FELLOW_NAV: { tab: FellowTab; label: string }[] = [
  { tab: "roles", label: "Roles" },
  { tab: "saved", label: "Saved" },
  { tab: "applied", label: "Applications" },
];

const LINK =
  "relative rounded-full px-3.5 py-2 text-sm font-medium transition-transform duration-300 ease-[var(--ease-spring)] hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink active:scale-95";

export function AppHeader({
  current,
  tab,
}: {
  current: "fellow" | "admin" | "account";
  /** Which Fellow page is showing, to mark it in the navigation. */
  tab?: FellowTab;
}) {
  const { profile, isAdmin, signOut } = useAuth();
  const navigate = useNavigate();

  const onSignOut = async () => {
    await signOut();
    navigate({ to: "/login" });
  };

  return (
    <>
      <a
        href="#main-content"
        className="sr-only z-50 rounded-full bg-ink px-4 py-2 text-sm font-semibold text-white focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:outline-none focus:ring-2 focus:ring-spring"
      >
        Skip to content
      </a>
      <header className="sticky top-0 z-30 border-b border-border/70 bg-background/85 backdrop-blur-xl supports-[backdrop-filter]:bg-background/70">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-6">
            <Link
              to="/jobs"
              className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-4"
              aria-label="Frontier Jobs home"
            >
              <FrontierLogo />
            </Link>
            {current !== "admin" && (
              <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
                {FELLOW_NAV.map((n) => {
                  const active = current === "fellow" && tab === n.tab;
                  return (
                    <Link
                      key={n.tab}
                      to="/jobs"
                      search={n.tab === "roles" ? {} : { tab: n.tab }}
                      aria-current={active ? "page" : undefined}
                      className={cn(LINK, active ? "text-ink" : "text-muted-foreground")}
                    >
                      {n.label}
                      {active && (
                        <span className="absolute inset-x-3.5 -bottom-[0.85rem] h-[3px] rounded-full bg-ink" />
                      )}
                    </Link>
                  );
                })}
              </nav>
            )}
          </div>

          <div className="flex items-center gap-2">
            {isAdmin && (
              <nav className="flex rounded-full border bg-card p-1" aria-label="Choose view">
                <Button
                  asChild
                  size="sm"
                  variant="ghost"
                  className={cn(
                    "h-8 rounded-full",
                    current !== "admin" ? "bg-ink text-white hover:bg-ink/90 hover:text-white" : "",
                  )}
                >
                  <Link to="/jobs" aria-current={current !== "admin" ? "page" : undefined}>
                    <UserRound className="size-4" />
                    <span className="hidden sm:inline">Fellow View</span>
                  </Link>
                </Button>
                <Button
                  asChild
                  size="sm"
                  variant="ghost"
                  className={cn(
                    "h-8 rounded-full",
                    current === "admin" ? "bg-spring text-ink hover:bg-spring/85" : "",
                  )}
                >
                  <Link to="/admin" aria-current={current === "admin" ? "page" : undefined}>
                    <Settings2 className="size-4" />
                    <span className="hidden sm:inline">Admin View</span>
                  </Link>
                </Button>
              </nav>
            )}

            <DropdownMenu modal={false}>
              <DropdownMenuTrigger
                className="group flex items-center gap-1.5 rounded-full border bg-card p-1 pr-2.5 transition-transform duration-300 ease-[var(--ease-spring)] hover:border-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink active:scale-95"
                aria-label="Your account"
              >
                <span
                  aria-hidden
                  className={cn(
                    "grid size-8 place-items-center rounded-full font-display text-xs font-bold text-ink",
                    companyTone(profile?.email),
                  )}
                >
                  {initials(profile?.full_name, profile?.email)}
                </span>
                <ChevronDown className="size-4 text-muted-foreground transition-transform duration-300 group-data-[state=open]:rotate-180" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60 rounded-2xl p-1.5">
                <DropdownMenuLabel className="font-normal">
                  <p className="truncate font-semibold">{profile?.full_name || "Your account"}</p>
                  <p className="truncate text-xs text-muted-foreground">{profile?.email}</p>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild className="rounded-xl">
                  <Link to="/account">
                    <UserRound className="size-4" />
                    Account
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild className="rounded-xl md:hidden">
                  <Link to="/jobs" search={{ tab: "saved" }}>
                    Saved roles
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild className="rounded-xl md:hidden">
                  <Link to="/jobs" search={{ tab: "applied" }}>
                    My applications
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild className="rounded-xl">
                  <Link to="/help">
                    <LifeBuoy className="size-4" />
                    Help and support
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={onSignOut} className="rounded-xl">
                  <LogOut className="size-4" />
                  Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>
    </>
  );
}
