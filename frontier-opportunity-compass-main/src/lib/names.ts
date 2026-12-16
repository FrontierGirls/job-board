import { monogram } from "@/lib/jobs";

/** First name from a profile's full name ("Tomisin Bamidele" → "Tomisin"); null if not set. */
export function firstName(fullName: string | null | undefined): string | null {
  const first = (fullName ?? "").trim().split(/\s+/)[0];
  return first ? first : null;
}

/** Initials for the account button: from the name if set, otherwise the email's first letter. */
export function initials(name: string | null | undefined, email: string | null | undefined) {
  if (name?.trim()) return monogram(name);
  return (email ?? "?").slice(0, 1).toUpperCase();
}
