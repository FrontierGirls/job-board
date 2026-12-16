export type ActionState = {
  status: "idle" | "success" | "error";
  message?: string;
};

export const ok = (message?: string): ActionState => ({ status: "success", message });
export const fail = (message: string): ActionState => ({ status: "error", message });

/** Turn a Supabase/PostgREST error into a message an administrator can act on. */
export function errorMessage(error: { message?: string; code?: string } | null | undefined): string {
  if (!error) return "Something went wrong. Please try again.";
  if (error.code === "42501") return "You do not have permission to do that.";
  if (error.code === "PGRST301" || error.code === "PGRST303") return "Your session has expired. Sign in again.";
  return error.message || "Something went wrong. Please try again.";
}
