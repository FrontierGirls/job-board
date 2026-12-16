"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type Result = { email: string; status: string; message?: string };

const STATUS_TEXT: Record<string, string> = {
  invited: "Invitation sent",
  already_registered: "Already has an account",
  invalid: "Not a valid email",
  error: "Failed",
};

export function InviteForm() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<Result[]>([]);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError(null);
    setResults([]);
    const supabase = createClient();
    const { data, error: fnError } = await supabase.functions.invoke("invite-users", {
      method: "POST",
      body: { emails: String(form.get("emails") ?? ""), role: String(form.get("role") ?? "fellow"), full_name: String(form.get("full_name") ?? "") },
    });
    setPending(false);
    if (fnError) {
      let text = "Invitations could not be sent.";
      try {
        const body = await (fnError as { context?: Response }).context?.json();
        if (body?.error) text = body.error;
      } catch {
        /* keep generic message */
      }
      setError(text);
      return;
    }
    setResults((data?.results ?? []) as Result[]);
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <div>
        <label className="label" htmlFor="emails">Email addresses</label>
        <textarea className="input min-h-28 font-mono" id="emails" name="emails" required
          placeholder={"one@example.com\ntwo@example.com"} />
        <p className="hint">One per line (or separated by commas). Up to 100 at a time.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="role">Access</label>
          <select className="input" id="role" name="role" defaultValue="fellow">
            <option value="fellow">Fellow (job board only)</option>
            <option value="admin">Administrator</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="full_name">Name (optional, single invite only)</label>
          <input className="input" id="full_name" name="full_name" autoComplete="off" />
        </div>
      </div>
      <button className="btn btn-primary" type="submit" disabled={pending}>{pending ? "Sending…" : "Send invitations"}</button>
      <div aria-live="polite">
        {error ? <p role="alert" className="rounded-md bg-bad-soft px-3 py-2 text-sm text-bad">{error}</p> : null}
        {results.length ? (
          <ul className="mt-2 divide-y divide-line rounded-lg border border-line text-sm">
            {results.map((r) => (
              <li key={r.email} className="flex justify-between gap-3 px-3 py-2">
                <span className="truncate">{r.email}</span>
                <span className={r.status === "invited" ? "text-ok" : r.status === "already_registered" ? "text-ink-muted" : "text-bad"}>
                  {STATUS_TEXT[r.status] ?? r.status}{r.message ? `: ${r.message}` : ""}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </form>
  );
}
