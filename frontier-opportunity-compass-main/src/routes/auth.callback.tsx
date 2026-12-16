import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";

import { FullPageMessage, Redirect } from "@/components/app/require-auth";
import { useAuth } from "@/lib/auth";
import { safeNext } from "@/lib/errors";

// Landing page for Supabase email links (invitations and password resets) that return
// tokens in the URL fragment. supabase-js reads the fragment and stores the session.

export const Route = createFileRoute("/auth/callback")({
  head: () => ({ meta: [{ title: "Signing you in — Frontier Jobs" }] }),
  component: AuthCallbackPage,
});

function readLinkInfo() {
  if (typeof window === "undefined") return { type: null, error: null, next: "/" };
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const query = new URLSearchParams(window.location.search);
  return {
    type: hash.get("type") ?? query.get("type"),
    error: hash.get("error_description") ?? query.get("error_description"),
    next: safeNext(query.get("next")),
  };
}

function AuthCallbackPage() {
  // Captured during the first render, before supabase-js clears the fragment.
  const [info] = useState(readLinkInfo);
  const { ready, session } = useAuth();

  if (info.error) return <Redirect to="/login" search={{ error: "link" }} />;
  if (!ready) return <FullPageMessage title="Signing you in…" />;
  if (!session) return <Redirect to="/login" search={{ error: "link" }} />;
  if (info.type === "invite" || info.type === "recovery" || info.next === "/set-password") {
    return <Redirect to="/set-password" />;
  }
  return <Redirect to={info.next} />;
}
