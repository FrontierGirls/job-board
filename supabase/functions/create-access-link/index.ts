// POST /functions/v1/create-access-link
// Body: { "type": "invite", "email": "a@x.org", "role"?: "fellow" | "admin", "full_name"?: string }
//    or { "type": "recovery", "user_id": "<uuid>" }
//
// Admin-only. Creates a one-time sign-in link that an administrator copies and shares privately, for
// when email (SMTP) is not set up. No email is sent. Uses Supabase Auth's admin generateLink with the
// service role key, which never leaves this function.
//
// The returned link points at the app's own /auth/confirm page with the hashed token, never at
// Supabase's verify endpoint: the page verifies the token in the browser, so link previews (WhatsApp,
// Slack, email scanners) cannot use it up. From there the existing flow continues to /set-password.
// Tokens are single use, expire after the Auth email OTP expiry (auth.email.otp_expiry), and creating a
// new link for the same person replaces the previous one.
//
// "invite"   creates the account (or refreshes the link for someone invited who has not joined yet).
//            Role comes only from the administrator's request; user metadata never sets roles.
// "recovery" resets the password of an existing, active account.
//
// Never logs or stores the link or token. Writes one audit line (who, for whom, which type).
// Secrets: SITE_URL. Supabase injects SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY.

import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders, env, json, publicKey } from "../_shared/http.ts";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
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
  const actorId = me?.user?.id ?? "unknown";

  let body: { type?: unknown; email?: unknown; user_id?: unknown; role?: unknown; full_name?: unknown };
  try {
    body = await req.json();
  } catch {
    return json(req, { error: "Body must be JSON" }, 400);
  }

  const siteUrl = (env("SITE_URL") ?? "").replace(/\/+$/, "");
  if (!/^https?:\/\/[^/\s]+$/.test(siteUrl)) {
    return json(req, { error: "SITE_URL is not set for the create-access-link function" }, 500);
  }

  const admin = createClient(env("SUPABASE_URL")!, env("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const confirmUrl = (tokenHash: string, type: "invite" | "recovery") =>
    `${siteUrl}/auth/confirm?${new URLSearchParams({ token_hash: tokenHash, type, next: "/set-password" })}`;

  if (body.type === "invite") {
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!EMAIL_RE.test(email)) return json(req, { error: "Enter one valid email address" }, 400);
    const role = body.role === "admin" ? "admin" : "fellow";
    const fullName = typeof body.full_name === "string" ? body.full_name.trim().slice(0, 120) : "";

    const { data, error } = await admin.auth.admin.generateLink({
      type: "invite",
      email,
      options: { data: fullName ? { full_name: fullName } : undefined, redirectTo: `${siteUrl}/set-password` },
    });
    if (error || !data?.properties?.hashed_token || !data.user) {
      const exists = /already (been )?registered|already exists|email_exists/i.test(
        `${error?.message ?? ""} ${(error as { code?: string } | null)?.code ?? ""}`,
      );
      return exists
        ? json(req, {
            error: `${email} has already joined. Use "Password Reset Link" next to their name instead.`,
            code: "already_registered",
          }, 409)
        : json(req, { error: "Could not create the invitation link. Try again." }, 502);
    }

    // Admin access is granted only here, from the administrator's request.
    if (role === "admin") {
      const { error: roleError } = await admin.from("profiles").update({ role: "admin" }).eq("id", data.user.id);
      if (roleError) return json(req, { error: "Created the account but could not give admin access" }, 500);
    }

    console.info(JSON.stringify({ audit: "access_link", type: "invite", actor: actorId, target: data.user.id, role }));
    return json(req, { type: "invite", email, link: confirmUrl(data.properties.hashed_token, "invite") });
  }

  if (body.type === "recovery") {
    const userId = typeof body.user_id === "string" ? body.user_id.trim() : "";
    if (!UUID_RE.test(userId)) return json(req, { error: "user_id is required" }, 400);

    const { data: profile } = await admin.from("profiles").select("status").eq("id", userId).maybeSingle();
    if (!profile) return json(req, { error: "Person not found" }, 404);
    if (profile.status !== "active") {
      return json(req, { error: "Their access is turned off. Restore access before creating a link." }, 409);
    }
    const { data: found, error: findError } = await admin.auth.admin.getUserById(userId);
    const email = found?.user?.email;
    if (findError || !email) return json(req, { error: "Person not found" }, 404);

    const { data, error } = await admin.auth.admin.generateLink({
      type: "recovery",
      email,
      options: { redirectTo: `${siteUrl}/set-password` },
    });
    if (error || !data?.properties?.hashed_token) {
      return json(req, { error: "Could not create the password reset link. Try again." }, 502);
    }

    console.info(JSON.stringify({ audit: "access_link", type: "recovery", actor: actorId, target: userId }));
    return json(req, { type: "recovery", email, link: confirmUrl(data.properties.hashed_token, "recovery") });
  }

  return json(req, { error: 'type must be "invite" or "recovery"' }, 400);
});
