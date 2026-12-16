"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "@/lib/backend/database.types";
import { supabaseEnv } from "./env";

/** Supabase client for Client Components (uses the signed-in user's cookies). */
export function createClient() {
  const { url, key } = supabaseEnv();
  return createBrowserClient<Database>(url, key);
}
