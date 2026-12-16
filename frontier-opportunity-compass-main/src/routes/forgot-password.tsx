import { Link, createFileRoute } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";

import { AuthShell, FormMessage } from "@/components/app/auth-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getSupabase } from "@/lib/supabase";

export const Route = createFileRoute("/forgot-password")({
  head: () => ({ meta: [{ title: "Reset password — Frontier Jobs" }] }),
  component: ForgotPasswordPage,
});

function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setPending(true);
    // The redirect URL must be in Supabase Auth's allow-list. The same message is shown
    // whether or not the account exists, so the form cannot be used to probe for members.
    await getSupabase().auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/auth/callback?next=/set-password`,
    });
    setPending(false);
    setSent(true);
  };

  return (
    <AuthShell
      title="Reset your password"
      subtitle="We'll email you a link to choose a new password."
    >
      {sent ? (
        <div className="space-y-4">
          <FormMessage tone="info">
            If an account exists for that address, a reset link is on its way. Check your inbox and
            spam folder.
          </FormMessage>
          <Link to="/login" className="block text-center text-sm underline underline-offset-4">
            Back to sign in
          </Link>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4">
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
          <Button
            type="submit"
            disabled={pending}
            className="h-10 w-full rounded-full bg-spring text-ink hover:bg-spring/85"
          >
            {pending ? "Sending…" : "Send reset link"}
          </Button>
          <Link to="/login" className="block text-center text-sm underline underline-offset-4">
            Back to sign in
          </Link>
        </form>
      )}
    </AuthShell>
  );
}
