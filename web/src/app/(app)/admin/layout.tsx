import type { ReactNode } from "react";
import { AdminNav } from "@/components/admin-nav";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  await requireAdmin();
  const supabase = await createClient();
  const { count } = await supabase.from("jobs").select("id", { count: "exact", head: true }).eq("status", "pending");
  return (
    <>
      <AdminNav pending={count ?? 0} />
      {children}
    </>
  );
}
