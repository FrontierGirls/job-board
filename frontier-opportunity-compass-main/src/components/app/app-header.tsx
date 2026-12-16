import { Link, useNavigate } from "@tanstack/react-router";
import { LogOut, Settings2, UserRound } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";

/** The app's name block, used as the brand in every header. */
export function BrandTitle() {
  return (
    <div>
      <p className="font-display text-xl font-semibold leading-none">Frontier Jobs</p>
      <p className="mt-1 hidden text-xs text-primary-foreground/60 sm:block">
        Women into Frontier Tech Fellowship
      </p>
    </div>
  );
}

export function AppHeader({ current }: { current: "fellow" | "admin" }) {
  const { profile, isAdmin, signOut } = useAuth();
  const navigate = useNavigate();

  const onSignOut = async () => {
    await signOut();
    navigate({ to: "/login" });
  };

  return (
    <header className="sticky top-0 z-30 bg-ink text-primary-foreground">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <BrandTitle />
        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <nav
              className="flex rounded-full border border-primary-foreground/20 p-1"
              aria-label="Choose view"
            >
              <Button
                asChild
                size="sm"
                variant="ghost"
                className={cn(
                  "rounded-full",
                  current === "fellow"
                    ? "bg-primary-foreground text-ink hover:bg-primary-foreground/90"
                    : "text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground",
                )}
              >
                <Link to="/jobs" aria-current={current === "fellow" ? "page" : undefined}>
                  <UserRound className="size-4" />
                  Fellow View
                </Link>
              </Button>
              <Button
                asChild
                size="sm"
                variant="ghost"
                className={cn(
                  "rounded-full",
                  current === "admin"
                    ? "bg-spring text-ink hover:bg-spring/85"
                    : "text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground",
                )}
              >
                <Link to="/admin" aria-current={current === "admin" ? "page" : undefined}>
                  <Settings2 className="size-4" />
                  Admin View
                </Link>
              </Button>
            </nav>
          )}
          <span
            className="hidden max-w-48 truncate text-xs text-primary-foreground/70 md:inline"
            title={profile?.email}
          >
            {profile?.full_name || profile?.email}
          </span>
          <Button
            size="sm"
            variant="ghost"
            onClick={onSignOut}
            className="rounded-full text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground"
          >
            <LogOut className="size-4" />
            Sign out
          </Button>
        </div>
      </div>
      <div className="h-1 bg-brand-gradient" />
    </header>
  );
}
