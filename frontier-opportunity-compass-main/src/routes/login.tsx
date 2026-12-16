import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";

import { AuthShell, FormMessage } from "@/components/app/auth-shell";
import { Redirect } from "@/components/app/require-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/lib/auth";
import { errorMessage, safeNext } from "@/lib/errors";
import { getSupabase } from "@/lib/supabase";

type LoginSearch = { next?: string | undefined; error?: string | undefined };

export const Route = createFileRoute("/login")({
  validateSearch: (s: Record<string, unknown>): LoginSearch => ({
    next: typeof s["next"] === "string" ? s["next"] : undefined,
    error: typeof s["error"] === "string" ? s["error"] : undefined,
  }),
  head: () => ({ meta: [{ title: "Sign in — Frontier Jobs" }] }),
  component: LoginPage,
});

function LoginPage() {
  const { next, error: linkError } = Route.useSearch();
  const { ready, session } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(
    linkError === "link"
      ? "That link has expired or was already used. Request a new one below."
      : null,
  );
  const [pending, setPending] = useState(false);

  if (ready && session) return <Redirect to={safeNext(next)} />;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setPending(true);
    setError(null);
    const { error: err } = await getSupabase().auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    setPending(false);
    if (err) {
      if (/invalid login credentials/i.test(err.message))
        setError("Email or password is incorrect.");
      else if (/email not confirmed/i.test(err.message))
        setError("Please accept your invitation email first.");
      else setError(errorMessage(err));
      return;
    }
    navigate({ to: safeNext(next), replace: true });
  };

  return (
    <AuthShell
      title="Sign in"
      subtitle="Frontier Jobs is for invited Fellows and the programme team."
    >
      <form onSubmit={onSubmit} className="space-y-4">
        {error && <FormMessage tone="error">{error}</FormMessage>}
        <div>
          <label htmlFor="email" className="text-sm font-medium">
            Email
          </label>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 h-10 rounded-full"
          />
        </div>
        <div>
          <label htmlFor="password" className="text-sm font-medium">
            Password
          </label>
          <Input
            id="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-1 h-10 rounded-full"
          />
        </div>
        <Button
          type="submit"
          disabled={pending || !ready}
          className="h-10 w-full rounded-full bg-spring text-ink hover:bg-spring/85"
        >
          {pending ? "Signing in…" : "Sign in"}
        </Button>
        <p className="text-center text-sm">
          <Link
            to="/forgot-password"
            className="underline underline-offset-4 hover:text-muted-foreground"
          >
            Forgotten your password?
          </Link>
        </p>
        <p className="text-center text-xs text-muted-foreground">
          No account? Access is by invitation from the Frontier team.
        </p>
      </form>
    </AuthShell>
  );
}
