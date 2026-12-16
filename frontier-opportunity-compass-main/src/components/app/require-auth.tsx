import { useLocation, useRouter } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";

export function FullPageMessage({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="max-w-md text-center">
        <p className="font-display text-xl font-semibold">{title}</p>
        {children && <div className="mt-2 text-sm text-muted-foreground">{children}</div>}
      </div>
    </div>
  );
}

/**
 * Client-side redirect that navigates once per destination. (TanStack's <Navigate> re-runs
 * navigation whenever its props object changes, which loops when the parent re-renders
 * while the navigation is pending.)
 */
export function Redirect({ to, search }: { to: string; search?: Record<string, string> }) {
  const router = useRouter();
  const query = new URLSearchParams(search).toString();
  const key = query ? `${to}${to.includes("?") ? "&" : "?"}${query}` : to;
  useEffect(() => {
    // Navigate by href so destinations that already carry a query string (e.g. ?next=/jobs?x=1) work.
    router.navigate({ href: key, replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return <FullPageMessage title="Redirecting…" />;
}

/**
 * Client-side route guard for convenience only. The database is the real control:
 * Fellows cannot read `jobs` or call admin functions whatever this component renders.
 */
export function RequireAuth({ admin = false, children }: { admin?: boolean; children: ReactNode }) {
  const { ready, configured, session, profile, isAdmin, signOut } = useAuth();
  const location = useLocation();
  // The page the user asked for, captured once: while the redirect to /login is pending this
  // component is still mounted and `location` already points at /login.
  const [requested] = useState(location.href);

  if (!ready) return <FullPageMessage title="Loading…" />;
  if (!configured) {
    return (
      <FullPageMessage title="Backend not configured">
        Set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> (see{" "}
        <code>.env.example</code>).
      </FullPageMessage>
    );
  }
  if (!session) return <Redirect to="/login" search={{ next: requested }} />;
  if (!profile || profile.status !== "active") {
    return (
      <FullPageMessage title="Your account is not active">
        Contact the Frontier team if you think this is a mistake.
        <div className="mt-4">
          <Button className="rounded-full" onClick={() => signOut()}>
            Sign out
          </Button>
        </div>
      </FullPageMessage>
    );
  }
  if (admin && !isAdmin) return <Redirect to="/jobs" />;
  return <>{children}</>;
}
