import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { AuthShell, FormMessage } from "@/components/app/auth-shell";
import { FullPageMessage, Redirect } from "@/components/app/require-auth";
import { PasswordInput } from "@/components/app/password-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/lib/auth";
import { errorMessage } from "@/lib/errors";
import { getSupabase } from "@/lib/supabase";

export const Route = createFileRoute("/set-password")({
  head: () => ({ meta: [{ title: "Choose a password — Frontier Jobs" }] }),
  component: SetPasswordPage,
});

const MIN_LENGTH = 10;

function SetPasswordPage() {
  const { ready, session } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  if (!ready) return <FullPageMessage title="Loading…" />;
  if (!session) return <Redirect to="/login" search={{ error: "link" }} />;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (password.length < MIN_LENGTH) return setError(`Use at least ${MIN_LENGTH} characters.`);
    if (password !== confirm) return setError("The passwords do not match.");
    setPending(true);
    setError(null);
    const { error: err } = await getSupabase().auth.updateUser({ password });
    setPending(false);
    if (err) return setError(errorMessage(err));
    toast.success("Password saved");
    navigate({ to: "/", replace: true });
  };

  return (
    <AuthShell
      title="Choose a password"
      subtitle={`Signed in as ${session.user.email ?? "your account"}.`}
    >
      <form onSubmit={onSubmit} className="space-y-4">
        {error && <FormMessage tone="error">{error}</FormMessage>}
        <div>
          <label htmlFor="password" className="text-sm font-medium">
            New password
          </label>
          <PasswordInput
            id="password"
            autoComplete="new-password"
            minLength={MIN_LENGTH}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-1 h-10 rounded-full"
          />
          <p className="mt-1 text-xs text-muted-foreground">At least {MIN_LENGTH} characters.</p>
        </div>
        <div>
          <label htmlFor="confirm" className="text-sm font-medium">
            Confirm password
          </label>
          <PasswordInput
            id="confirm"
            autoComplete="new-password"
            required
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            className="mt-1 h-10 rounded-full"
          />
        </div>
        <Button
          type="submit"
          disabled={pending}
          className="h-10 w-full rounded-full bg-spring text-ink hover:bg-spring/85"
        >
          {pending ? "Saving…" : "Save password"}
        </Button>
      </form>
    </AuthShell>
  );
}
