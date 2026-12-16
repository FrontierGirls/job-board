"use client";

import { useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export function CallbackHandler() {
  const router = useRouter();
  const params = useSearchParams();

  useEffect(() => {
    const nextParam = params.get("next") ?? "/set-password";
    const next = nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/";
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const accessToken = hash.get("access_token");
    const refreshToken = hash.get("refresh_token");
    const errorDescription = hash.get("error_description");

    if (errorDescription || !accessToken || !refreshToken) {
      router.replace("/login?error=link");
      return;
    }

    const supabase = createClient();
    supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken }).then(({ error }) => {
      // Remove tokens from the address bar and history.
      window.history.replaceState(null, "", window.location.pathname);
      if (error) {
        router.replace("/login?error=link");
      } else {
        router.replace(next);
        router.refresh();
      }
    });
  }, [params, router]);

  return <p role="status" className="text-ink-muted">Signing you in…</p>;
}
