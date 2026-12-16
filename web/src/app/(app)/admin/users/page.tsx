import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth";
import { Badge, Notice, PageHeader } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { InviteForm } from "@/components/invite-form";
import { formatDate } from "@/lib/format";
import { setUserRole, setUserStatus } from "../actions";

export const metadata: Metadata = { title: "People" };

export default async function UsersPage() {
  const me = await requireAdmin();
  const supabase = await createClient();
  const { data: people, error } = await supabase
    .from("profiles").select("id, email, full_name, role, status, created_at")
    .order("role").order("email").limit(1000);

  return (
    <>
      <PageHeader
        title="People"
        description="Access is invite-only. The platform stores only an email address, an optional name and a role: no CVs, programme records or CRM data."
      />
      <section aria-labelledby="invite" className="card mb-8 p-5">
        <h2 id="invite" className="mb-3 text-lg font-semibold">Invite Fellows or administrators</h2>
        <InviteForm />
      </section>

      {error ? <Notice tone="bad">{error.message}</Notice> : (
        <div className="card overflow-x-auto">
          <table className="table">
            <thead>
              <tr><th scope="col">Person</th><th scope="col">Access</th><th scope="col">Joined</th><th scope="col"><span className="sr-only">Actions</span></th></tr>
            </thead>
            <tbody>
              {(people ?? []).map((p) => (
                <tr key={p.id}>
                  <td>
                    <p className="font-medium">{p.full_name || p.email}</p>
                    {p.full_name ? <p className="text-xs text-ink-muted">{p.email}</p> : null}
                  </td>
                  <td className="space-x-1">
                    <Badge tone={p.role === "admin" ? "brand" : "neutral"}>{p.role === "admin" ? "Administrator" : "Fellow"}</Badge>
                    {p.status === "disabled" ? <Badge tone="bad">Access off</Badge> : null}
                  </td>
                  <td className="whitespace-nowrap text-sm">{formatDate(p.created_at)}</td>
                  <td>
                    {p.id === me.id ? <span className="text-xs text-ink-muted">You</span> : (
                      <div className="flex flex-wrap justify-end gap-2">
                        <ActionForm action={setUserRole}>
                          <input type="hidden" name="user_id" value={p.id} />
                          <input type="hidden" name="role" value={p.role === "admin" ? "fellow" : "admin"} />
                          <SubmitButton className="btn btn-secondary btn-sm" pendingText="…">
                            {p.role === "admin" ? "Make Fellow" : "Make admin"}
                          </SubmitButton>
                        </ActionForm>
                        <ActionForm action={setUserStatus} confirm={p.status === "active" ? `Turn off access for ${p.email}?` : undefined}>
                          <input type="hidden" name="user_id" value={p.id} />
                          <input type="hidden" name="status" value={p.status === "active" ? "disabled" : "active"} />
                          <SubmitButton className={`btn btn-sm ${p.status === "active" ? "btn-danger" : "btn-secondary"}`} pendingText="…">
                            {p.status === "active" ? "Turn off access" : "Restore access"}
                          </SubmitButton>
                        </ActionForm>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
