import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";

// Browser-only Supabase client. Uses the public anon/publishable key only: every
// permission is enforced by the database (RLS + SECURITY DEFINER functions), so this
// key is safe in the browser. Never put the service-role / secret key in a VITE_ variable.

export type Supabase = SupabaseClient<Database>;

let client: Supabase | null = null;

export function supabaseConfigured(): boolean {
  return Boolean(import.meta.env.VITE_SUPABASE_URL && supabaseKey());
}

function supabaseKey(): string | undefined {
  return import.meta.env.VITE_SUPABASE_ANON_KEY || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
}

export function getSupabase(): Supabase {
  if (typeof window === "undefined") {
    throw new Error(
      "getSupabase() is browser-only; call it from effects, event handlers or query functions.",
    );
  }
  if (!client) {
    const url = import.meta.env.VITE_SUPABASE_URL;
    const key = supabaseKey();
    if (!url || !key) {
      throw new Error(
        "Supabase is not configured: set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.",
      );
    }
    client = createClient<Database>(url, key, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: "implicit",
      },
    });
  }
  return client;
}
