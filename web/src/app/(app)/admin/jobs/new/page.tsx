import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth";
import { PageHeader } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { JobFields } from "@/components/job-fields";
import { createJob } from "../../actions";

export const metadata: Metadata = { title: "Add a job" };

export default async function NewJobPage() {
  await requireAdmin();
  const supabase = await createClient();
  const { data: families } = await supabase.from("role_families").select("name").eq("enabled", true).order("sort_order");
  return (
    <>
      <p className="mb-4 text-sm"><Link className="link" href="/admin/review">← Review queue</Link></p>
      <PageHeader
        title="Add a job manually"
        description="For roles from employer partners, email alerts (LinkedIn, Indeed) or careers pages without a feed. It joins the review queue; publish it with the approval checklist."
      />
      <ActionForm action={createJob} className="card space-y-6 p-5">
        <JobFields families={(families ?? []).map((f) => f.name)} showSourceUrl />
        <SubmitButton pendingText="Adding…">Add to review queue</SubmitButton>
      </ActionForm>
    </>
  );
}
