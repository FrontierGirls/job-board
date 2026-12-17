import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";

import { FormMessage } from "@/components/app/auth-shell";
import { Redirect } from "@/components/app/require-auth";
import { SignInLayout } from "@/components/app/sign-in-layout";
import { PasswordInput } from "@/components/app/password-input";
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
    <SignInLayout
      title="Welcome back."
      subtitle="Sign in to explore opportunities curated for your next career move."
      footer={
        <>
          No account yet? Access is by invitation from the Frontier team. Check your inbox for your
          invite.
        </>
      }
    >
      <form onSubmit={onSubmit} className="space-y-5">
        {error && <FormMessage tone="error">{error}</FormMessage>}
        <Field id="email" label="Email address">
          <Input
            id="email"
            type="email"
            autoComplete="email"
            required
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={FIELD}
          />
        </Field>
        <Field
          id="password"
          label="Password"
          action={
            <Link
              to="/forgot-password"
              className="-my-1.5 inline-flex min-h-7 items-center rounded px-1 text-xs font-medium text-ink underline decoration-ink/30 underline-offset-4 transition-[text-decoration-color] hover:decoration-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aqua focus-visible:ring-offset-2"
            >
              Forgotten your password?
            </Link>
          }
        >
          <PasswordInput
            id="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={FIELD}
          />
        </Field>
        <Button
          type="submit"
          disabled={pending || !ready}
          className="group h-12 w-full rounded-xl bg-ink text-base font-semibold text-white shadow-lift transition-[transform,opacity] duration-300 ease-[var(--ease-spring)] hover:-translate-y-0.5 hover:bg-ink focus-visible:ring-2 focus-visible:ring-aqua focus-visible:ring-offset-2 active:translate-y-0 active:scale-[0.98] disabled:opacity-60"
        >
          {pending ? "Signing in…" : "Sign in"}
          {!pending && (
            <ArrowRight className="size-4 text-spring transition-transform duration-300 ease-[var(--ease-spring)] group-hover:translate-x-1" />
          )}
        </Button>
      </form>
    </SignInLayout>
  );
}

const FIELD =
  "mt-2 h-12 rounded-xl border-ink/15 bg-card px-4 text-base shadow-[0_1px_2px_oklch(0.16_0.005_230/5%)] placeholder:text-muted-foreground/60 focus-visible:border-ink focus-visible:ring-4 focus-visible:ring-aqua/40";

function Field({
  id,
  label,
  action,
  children,
}: {
  id: string;
  label: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-sm font-semibold text-ink">
          {label}
        </label>
        {action}
      </div>
      {children}
    </div>
  );
}
