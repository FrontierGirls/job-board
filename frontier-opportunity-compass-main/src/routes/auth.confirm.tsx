import type { EmailOtpType } from "@supabase/supabase-js";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { FullPageMessage, Redirect } from "@/components/app/require-auth";
import { useAuth } from "@/lib/auth";
import { safeNext } from "@/lib/errors";
import { getSupabase } from "@/lib/supabase";

// Landing page for email templates that link with ?token_hash=…&type=… (recommended in
// docs/SETUP.md for the hosted project). Verifies the one-time token, then continues.

type ConfirmSearch = {
  token_hash?: string | undefined;
  type?: string | undefined;
  next?: string | undefined;
};

export const Route = createFileRoute("/auth/confirm")({
  validateSearch: (s: Record<string, unknown>): ConfirmSearch => ({
    token_hash: typeof s["token_hash"] === "string" ? s["token_hash"] : undefined,
    type: typeof s["type"] === "string" ? s["type"] : undefined,
    next: typeof s["next"] === "string" ? s["next"] : undefined,
  }),
  head: () => ({ meta: [{ title: "Confirming — Frontier Jobs" }] }),
  component: AuthConfirmPage,
});

const OTP_TYPES = ["invite", "recovery", "email", "magiclink", "signup", "email_change"];

function AuthConfirmPage() {
  const { token_hash, type, next } = Route.useSearch();
  const [result, setResult] = useState<"pending" | "ok" | "failed">("pending");
  const { ready, session } = useAuth();

  useEffect(() => {
    if (!token_hash || !type || !OTP_TYPES.includes(type)) {
      setResult("failed");
      return;
    }
    getSupabase()
      .auth.verifyOtp({ token_hash, type: type as EmailOtpType })
      .then(({ error }) => setResult(error ? "failed" : "ok"));
  }, [token_hash, type]);

  // Wait until the app's auth state has the new session too; redirecting earlier sent invitees from
  // /set-password (no session yet) to /login and on to the board without choosing a password.
  if (result === "pending" || (result === "ok" && (!ready || !session)))
    return <FullPageMessage title="Confirming your link…" />;
  if (result === "failed") return <Redirect to="/login" search={{ error: "link" }} />;
  if (type === "invite" || type === "recovery") return <Redirect to="/set-password" />;
  return <Redirect to={safeNext(next)} />;
}
