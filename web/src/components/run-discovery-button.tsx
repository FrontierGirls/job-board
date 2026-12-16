"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

/** Starts a discovery run through the trigger-discovery Edge Function. */
export function RunDiscoveryButton({ disabled }: { disabled?: boolean }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);

  async function run() {
    setPending(true);
    setMessage(null);
    const supabase = createClient();
    const { data, error } = await supabase.functions.invoke("trigger-discovery", { method: "POST", body: {} });
    setPending(false);
    if (error) {
      let text = "Could not start discovery.";
      try {
        const body = await (error as { context?: Response }).context?.json();
        if (body?.error) text = body.error;
      } catch {
        /* keep generic message */
      }
      setMessage({ tone: "bad", text });
    } else {
      setMessage({ tone: "ok", text: "Discovery started. Results appear on the Discovery runs page in a few minutes." });
      void data;
    }
    router.refresh();
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <button type="button" className="btn btn-primary" onClick={run} disabled={pending || disabled}>
        {pending ? "Starting…" : disabled ? "Discovery running…" : "Run discovery now"}
      </button>
      <div aria-live="polite">
        {message ? (
          <p role={message.tone === "bad" ? "alert" : "status"}
             className={`max-w-md rounded-md px-3 py-2 text-sm ${message.tone === "bad" ? "bg-bad-soft text-bad" : "bg-ok-soft text-ok"}`}>
            {message.text}
          </p>
        ) : null}
      </div>
    </div>
  );
}
