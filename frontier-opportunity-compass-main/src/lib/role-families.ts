import { useQuery } from "@tanstack/react-query";

import { getSupabase } from "@/lib/supabase";

/** Enabled role categories in Settings order (admins only: role_families is admin-readable). */
export function useRoleFamilies() {
  return useQuery({
    queryKey: ["admin", "role-families"],
    queryFn: async () => {
      const { data, error } = await getSupabase()
        .from("role_families")
        .select("name")
        .eq("enabled", true)
        .order("sort_order");
      if (error) throw error;
      return (data ?? []).map((r) => r.name as string);
    },
    staleTime: 5 * 60_000,
  });
}
