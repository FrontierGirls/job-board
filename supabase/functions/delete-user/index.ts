// POST /functions/v1/delete-user
// Body: { "user_id": "<uuid>" }
//
// Admin-only. Permanently deletes a person's account and email address from Supabase Auth.
// Their profile and saved application marks are removed with it (foreign keys cascade); jobs they
// reviewed keep their history with the reviewer cleared. Cannot be undone.
//
// Safeguards: the caller must be an active admin; nobody can delete themselves; the person's
// access must already be turned off (admin_set_user_status), so a deletion is always a deliberate
// second step and can never remove the last active administrator.

import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders, env, json, publicKey } from "../_shared/http.ts";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
  if (req.method !== "POST") return json(req, { error: "Method not allowed" }, 405);

  const authorization = req.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return json(req, { error: "Sign in required" }, 401);

  const userClient = createClient(env("SUPABASE_URL")!, publicKey(), {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: isAdmin, error: adminError } = await userClient.rpc("is_admin");
  if (adminError || isAdmin !== true) return json(req, { error: "Administrator access required" }, 403);
  const { data: me } = await userClient.auth.getUser();

  let body: { user_id?: unknown };
  try {
    body = await req.json();
  } catch {
    return json(req, { error: "Body must be JSON" }, 400);
  }
  const userId = typeof body.user_id === "string" ? body.user_id.trim() : "";
  if (!UUID_RE.test(userId)) return json(req, { error: "user_id is required" }, 400);
  if (me?.user?.id === userId) return json(req, { error: "You cannot delete your own account" }, 400);

  const admin = createClient(env("SUPABASE_URL")!, env("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: profile, error: profileError } = await admin
    .from("profiles").select("id, email, status").eq("id", userId).maybeSingle();
  if (profileError) return json(req, { error: profileError.message }, 500);
  if (!profile) return json(req, { error: "User not found" }, 404);
  if (profile.status !== "disabled") {
    return json(req, { error: "Turn off this person's access before deleting them" }, 409);
  }

  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) return json(req, { error: error.message }, 500);
  console.log(`delete-user: ${me?.user?.id} deleted ${userId}`);
  return json(req, { deleted: { id: userId, email: profile.email } });
});
