import { useQuery } from "@tanstack/react-query";

import { getSupabase } from "@/lib/supabase";

/** The programme's contact details, set by an administrator in Settings (public to read). */
export type ContactInfo = { email: string; name: string | null } | null;

export const CONTACT_KEY = ["contact-info"] as const;

export function useContactInfo() {
  return useQuery({
    queryKey: CONTACT_KEY,
    queryFn: async (): Promise<ContactInfo> => {
      const { data, error } = await getSupabase().rpc("get_contact_info");
      if (error) throw error;
      return (data as ContactInfo) ?? null;
    },
    staleTime: 10 * 60_000,
  });
}
