import type { Metadata } from "next";
import { Suspense } from "react";
import { CallbackHandler } from "./callback-handler";

export const metadata: Metadata = { title: "Signing you in" };

// Invitation links sent with Supabase's default email template arrive here with
// the session in the URL fragment (#access_token=...). The fragment never
// reaches the server, so a small client component stores the session.
export default function CallbackPage() {
  return (
    <main id="main" className="flex flex-1 items-center justify-center p-8">
      <Suspense fallback={<p className="text-ink-muted">Signing you in…</p>}>
        <CallbackHandler />
      </Suspense>
    </main>
  );
}
