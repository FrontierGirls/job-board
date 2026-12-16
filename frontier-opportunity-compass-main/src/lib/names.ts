/** First name from a profile's full name ("Tomisin Bamidele" → "Tomisin"); null if not set. */
export function firstName(fullName: string | null | undefined): string | null {
  const first = (fullName ?? "").trim().split(/\s+/)[0];
  return first ? first : null;
}
