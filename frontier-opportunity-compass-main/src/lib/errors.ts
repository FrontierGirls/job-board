// Turn Supabase / PostgREST errors into messages an admin or Fellow can act on.
// Database functions raise errors written for admins (errcode 22023 etc.), so those
// messages are shown as-is; permission and session errors get friendlier wording.

type MaybeError = { code?: string; message?: string; status?: number } | null | undefined;

export function errorMessage(error: unknown): string {
  const e = error as MaybeError;
  const code = e?.code ?? "";
  const message = e?.message ?? (typeof error === "string" ? error : "");
  if (code === "42501" || /Administrator access required/i.test(message)) {
    return "You do not have permission to do that.";
  }
  if (code === "PGRST301" || code === "PGRST303" || /JWT expired|invalid JWT/i.test(message)) {
    return "Your session has expired. Please sign in again.";
  }
  if (/Failed to fetch|NetworkError|Load failed/i.test(message)) {
    return "Could not reach the server. Check your connection and try again.";
  }
  return message || "Something went wrong. Please try again.";
}

/** Only allow same-site relative paths as post-login destinations. */
export function safeNext(next: unknown, fallback = "/"): string {
  if (typeof next !== "string") return fallback;
  const hasControlOrBackslash = [...next].some((ch) => ch === "\\" || ch.charCodeAt(0) < 0x20);
  if (!next.startsWith("/") || next.startsWith("//") || hasControlOrBackslash) return fallback;
  return next;
}

/** Edge Function errors carry a JSON body ({ error }) explaining what went wrong. */
export async function functionErrorMessage(error: unknown): Promise<string> {
  const ctx = (error as { context?: unknown }).context;
  if (ctx instanceof Response) {
    try {
      const body = (await ctx.clone().json()) as { error?: string };
      if (body.error) return body.error;
    } catch {
      /* fall through */
    }
  }
  return errorMessage(error);
}
