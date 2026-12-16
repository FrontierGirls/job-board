// POST /functions/v1/invite-users
// Body: { "emails": ["a@x.org", ...] | "a@x.org\nb@x.org", "role": "fellow" | "admin", "full_name"?: string }
//
// Admin-only. Sends Supabase Auth invitation emails (invite-only onboarding,
// FR19). Stores nothing beyond the email (and optional name) in Auth and the
// profile row. Uses the service role key, which never leaves this function.
//
// Secrets: SITE_URL (e.g. https://frontier-jobs.vercel.app). Supabase injects
// SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY automatically.
//
// IMPORTANT: Supabase's built-in email service only sends a few emails per
// hour. Configure custom SMTP (Auth > SMTP settings) before inviting a cohort.

import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders, env, json, publicKey } from "../_shared/http.ts";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_PER_CALL = 100;

type Result = { email: string; status: "invited" | "already_registered" | "invalid" | "error"; message?: string };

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

  let body: { emails?: unknown; role?: unknown; full_name?: unknown };
  try {
    body = await req.json();
  } catch {
    return json(req, { error: "Body must be JSON" }, 400);
  }

  const role = body.role === "admin" ? "admin" : "fellow";
  const fullName = typeof body.full_name === "string" && body.full_name.trim() ? body.full_name.trim() : undefined;
  const rawList = Array.isArray(body.emails) ? body.emails.join("\n") : typeof body.emails === "string" ? body.emails : "";
  const emails = [...new Set(rawList.split(/[\s,;]+/).map((e) => e.trim().toLowerCase()).filter(Boolean))];

  if (emails.length === 0) return json(req, { error: "Add at least one email address" }, 400);
  if (emails.length > MAX_PER_CALL) return json(req, { error: `Invite at most ${MAX_PER_CALL} people at a time` }, 400);

  const siteUrl = env("SITE_URL");
  if (!siteUrl) return json(req, { error: "SITE_URL is not set for the invite-users function" }, 500);

  const admin = createClient(env("SUPABASE_URL")!, env("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const results: Result[] = [];
  for (const email of emails) {
    if (!EMAIL_RE.test(email)) {
      results.push({ email, status: "invalid" });
      continue;
    }
    const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
      redirectTo: `${siteUrl.replace(/\/$/, "")}/auth/callback?next=/set-password`,
      data: fullName && emails.length === 1 ? { full_name: fullName } : undefined,
    });
    if (error) {
      const already = /already (been )?registered|already exists|email_exists/i.test(`${error.message} ${error.code ?? ""}`);
      results.push({ email, status: already ? "already_registered" : "error", message: already ? undefined : error.message });
      continue;
    }
    if (role === "admin" && data.user) {
      const { error: roleError } = await admin.from("profiles").update({ role: "admin" }).eq("id", data.user.id);
      if (roleError) {
        results.push({ email, status: "error", message: `Invited, but could not make admin: ${roleError.message}` });
        continue;
      }
    }
    results.push({ email, status: "invited" });
  }

  return json(req, { results });
});
