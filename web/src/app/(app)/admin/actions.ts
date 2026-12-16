"use server";

// Server Actions for the admin portal. Each one re-checks the session
// (requireAdmin) and then calls a database function that checks is_admin()
// again, so permissions hold even if this UI is replaced.

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { errorMessage, fail, ok, type ActionState } from "@/lib/action-state";
import { CHECKLIST, EMPLOYER_CONNECTORS } from "@/lib/backend/labels";
import type { Json } from "@/lib/backend/database.types";

const str = (fd: FormData, key: string) => String(fd.get(key) ?? "").trim();
const lines = (value: string) => value.split(/\n|,/).map((s) => s.trim()).filter(Boolean);

function refreshAll() {
  revalidatePath("/admin", "layout");
  revalidatePath("/jobs", "layout");
}

// ---------------------------------------------------------------------------
// Jobs
// ---------------------------------------------------------------------------

export async function approveJob(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const checklist: Record<string, string> = {};
  for (const item of CHECKLIST) {
    const value = str(fd, item.key);
    if (!value) return fail(`Answer "${item.label}" before publishing.`);
    if (value === "no") return fail(`"${item.label}" is answered no. Reject the job instead of publishing it.`);
    checklist[item.key] = value;
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_approve_job", {
    p_job_id: str(fd, "job_id"), p_checklist: checklist, p_note: str(fd, "note") || null,
  });
  if (error) return fail(errorMessage(error));
  refreshAll();
  return ok("Published. Fellows can see this role now.");
}

export async function rejectJob(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_reject_job", { p_job_id: str(fd, "job_id"), p_note: str(fd, "note") || null });
  if (error) return fail(errorMessage(error));
  refreshAll();
  if (str(fd, "then") === "queue") redirect("/admin/review");
  return ok("Rejected. Future discovery runs will keep it rejected.");
}

export async function archiveJob(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_archive_job", { p_job_id: str(fd, "job_id"), p_note: str(fd, "note") || null });
  if (error) return fail(errorMessage(error));
  refreshAll();
  return ok("Removed from the board.");
}

export async function restoreJob(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_restore_job", { p_job_id: str(fd, "job_id"), p_note: str(fd, "note") || null });
  if (error) return fail(errorMessage(error));
  refreshAll();
  return ok("Moved back to the review queue.");
}

const EDITABLE = [
  "title", "company", "location", "region", "workplace_type", "opportunity_type", "seniority", "role_family",
  "description", "salary", "apply_url", "posted_at", "deadline", "uk_eligibility", "eligibility_notes",
  "sponsorship", "internal_notes",
] as const;

function normalise(field: string, value: unknown): string {
  if (value === null || value === undefined) return "";
  const text = String(value).trim();
  return field === "posted_at" ? text.slice(0, 10) : text;
}

export async function updateJob(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const jobId = str(fd, "job_id");
  const supabase = await createClient();
  const { data: current, error: loadError } = await supabase.from("jobs").select("*").eq("id", jobId).single();
  if (loadError || !current) return fail(errorMessage(loadError));

  // Send only fields that actually changed, so only those get locked.
  const changes: Record<string, string | null> = {};
  for (const field of EDITABLE) {
    if (!fd.has(field)) continue;
    const next = str(fd, field);
    if (next !== normalise(field, current[field])) changes[field] = next || null;
  }
  if (Object.keys(changes).length === 0) return ok("No changes to save.");

  const { error } = await supabase.rpc("admin_update_job", { p_job_id: jobId, p_changes: changes });
  if (error) return fail(errorMessage(error));
  refreshAll();
  return ok(`Saved ${Object.keys(changes).length} change(s). Edited fields will not be overwritten by discovery.`);
}

export async function createJob(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const job: Record<string, string> = {};
  for (const field of [...EDITABLE, "source_url"]) {
    const value = str(fd, field);
    if (value) job[field] = value;
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_create_job", { p_job: job });
  if (error || !data) return fail(errorMessage(error));
  refreshAll();
  redirect(`/admin/jobs/${data.id}?created=1`);
}

// ---------------------------------------------------------------------------
// Sources
// ---------------------------------------------------------------------------

export async function setSourceEnabled(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const enable = str(fd, "enabled") === "true";
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_set_source_enabled", {
    p_source_id: str(fd, "source_id"), p_enabled: enable, p_terms_confirmed: fd.get("terms_confirmed") === "on",
  });
  if (error) return fail(errorMessage(error));
  revalidatePath("/admin", "layout");
  return ok(enable ? "Enabled. It will be included in the next discovery run." : "Disabled.");
}

export async function updateSource(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  let config: Json;
  try {
    config = JSON.parse(str(fd, "config") || "{}");
    if (typeof config !== "object" || config === null || Array.isArray(config)) throw new Error();
  } catch {
    return fail("Config must be a JSON object, e.g. {\"board_token\": \"acme\"}.");
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_upsert_source", {
    p_source: {
      id: str(fd, "source_id"),
      name: str(fd, "name"),
      website: str(fd, "website"),
      attribution: str(fd, "attribution"),
      notes: str(fd, "notes"),
      terms_status: str(fd, "terms_status") || null,
      config,
    },
  });
  if (error) return fail(errorMessage(error));
  revalidatePath("/admin", "layout");
  return ok("Source saved.");
}

export async function addEmployerSource(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const connector = EMPLOYER_CONNECTORS.find((c) => c.value === str(fd, "connector"));
  if (!connector) return fail("Choose the employer's job board platform.");
  const identifier = str(fd, "identifier").replace(/^https?:\/\/[^/]+\//, "").split(/[/?#]/)[0];
  const name = str(fd, "name");
  if (!name || !identifier) return fail("Enter the employer name and board identifier.");
  const key = (str(fd, "key") || `${connector.value}-${identifier}`).toLowerCase().replace(/[^a-z0-9_-]+/g, "-").slice(0, 63);

  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_upsert_source", {
    p_source: {
      key,
      name,
      connector: connector.value,
      config: { [connector.field]: identifier, company_name: name },
      website: str(fd, "website"),
      attribution: str(fd, "attribution") || `${name} careers`,
      notes: str(fd, "notes"),
    },
  });
  if (error) return fail(errorMessage(error));
  revalidatePath("/admin", "layout");
  return ok(`Added ${name}. Check its terms, then enable it below.`);
}

// ---------------------------------------------------------------------------
// Settings and role families
// ---------------------------------------------------------------------------

export async function updateSetting(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const key = str(fd, "key");
  const raw = str(fd, "value");
  let value: Json;
  if (str(fd, "kind") === "list") {
    value = fd.getAll("value").map(String);
    if (value.length === 0) return fail("Choose at least one option.");
  } else {
    value = raw === "true" ? true : raw === "false" ? false : Number(raw);
    if (typeof value === "number" && !Number.isFinite(value)) return fail("Enter a number.");
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_update_setting", { p_key: key, p_value: value });
  if (error) return fail(errorMessage(error));
  revalidatePath("/admin/settings");
  return ok("Saved.");
}

export async function upsertRoleFamily(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_upsert_role_family", {
    p_family: {
      id: str(fd, "id") || null,
      name: str(fd, "name"),
      job_titles: lines(str(fd, "job_titles")),
      match_terms: lines(str(fd, "match_terms")),
      search_terms: lines(str(fd, "search_terms")),
      enabled: fd.get("enabled") === "on",
      sort_order: Number(str(fd, "sort_order") || 100),
    },
  });
  if (error) return fail(errorMessage(error));
  revalidatePath("/admin/settings");
  return ok("Role family saved. Changes apply from the next discovery run.");
}

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------

export async function setUserRole(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_set_user_role", { p_user_id: str(fd, "user_id"), p_role: str(fd, "role") });
  if (error) return fail(errorMessage(error));
  revalidatePath("/admin/users");
  return ok("Role updated.");
}

export async function setUserStatus(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_set_user_status", { p_user_id: str(fd, "user_id"), p_status: str(fd, "status") });
  if (error) return fail(errorMessage(error));
  revalidatePath("/admin/users");
  return ok("Access updated.");
}
