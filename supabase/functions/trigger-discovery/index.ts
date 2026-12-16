// POST /functions/v1/trigger-discovery
//
// Lets an administrator start a discovery run from any frontend.
//   1. Queues a run with admin_request_discovery_run() using the caller's own
//      session, so the database enforces "admins only" and "one run at a time".
//   2. Asks GitHub Actions to start .github/workflows/discovery.yml with the
//      run id. If GitHub rejects it, the run is marked failed with the reason.
//
// Secrets (supabase secrets set ...):
//   GITHUB_TOKEN     fine-grained token with "Actions: read and write" on the repo
//   GITHUB_REPO      owner/name, e.g. girls-talk/frontier-job-board
//   GITHUB_WORKFLOW  optional, default discovery.yml
//   GITHUB_REF       optional, default main
//
// Response: 202 { run } | 401 | 403 | 409 (already running) | 502 (GitHub error)

import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders, env, json, publicKey } from "../_shared/http.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
  if (req.method !== "POST") return json(req, { error: "Method not allowed" }, 405);

  const authorization = req.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return json(req, { error: "Sign in required" }, 401);

  const supabase = createClient(env("SUPABASE_URL")!, publicKey(), {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: run, error } = await supabase.rpc("admin_request_discovery_run");
  if (error || !run) {
    const status = error?.code === "42501" ? 403 : error?.code === "55000" ? 409 : 400;
    return json(req, { error: error?.message ?? "Could not queue a discovery run" }, status);
  }

  const token = env("GITHUB_TOKEN");
  const repo = env("GITHUB_REPO");
  const workflow = env("GITHUB_WORKFLOW", "discovery.yml");
  const ref = env("GITHUB_REF", "main");

  const fail = async (message: string, status: number) => {
    await supabase.rpc("admin_mark_run_dispatch_failed", { p_run_id: run.id, p_error: message });
    return json(req, { error: message, run_id: run.id }, status);
  };

  if (!token || !repo) {
    return fail(
      "GitHub is not configured. Set GITHUB_TOKEN and GITHUB_REPO for the trigger-discovery function, or run the 'Job discovery' workflow from the GitHub Actions tab.",
      500,
    );
  }

  let resp: Response;
  try {
    resp = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/${workflow}/dispatches`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "frontier-job-board",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ ref, inputs: { run_id: run.id } }),
    });
  } catch (err) {
    return fail(`Could not reach GitHub: ${(err as Error).message}`, 502);
  }

  if (!resp.ok) {
    const detail = (await resp.text()).slice(0, 400);
    return fail(`GitHub refused to start the workflow (HTTP ${resp.status}). ${detail}`, 502);
  }

  return json(req, { run }, 202);
});
