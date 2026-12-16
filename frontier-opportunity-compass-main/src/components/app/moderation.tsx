import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Archive, Check, Pencil, RotateCcw, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { JobEditorDialog } from "@/components/app/job-editor";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { errorMessage } from "@/lib/errors";
import type { BoardJob } from "@/lib/jobs";
import { getSupabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";

type Action = "approve" | "reject" | "archive" | "restore";

/** Every admin write goes through a SECURITY DEFINER function that re-checks admin rights. */
async function runAction(action: Action, jobId: string, note: string | null) {
  const supabase = getSupabase();
  const p_note = note?.trim() || null;
  const result =
    action === "approve"
      ? await supabase.rpc("admin_approve_job", {
          p_job_id: jobId,
          p_checklist: {},
          p_note,
        })
      : action === "reject"
        ? await supabase.rpc("admin_reject_job", { p_job_id: jobId, p_note })
        : action === "archive"
          ? await supabase.rpc("admin_archive_job", { p_job_id: jobId, p_note })
          : await supabase.rpc("admin_restore_job", { p_job_id: jobId, p_note });
  if (result.error) throw result.error;
  return result.data;
}

const SUCCESS: Record<Action, string> = {
  approve: "Published to the Fellow board",
  reject: "Role rejected",
  archive: "Removed from the Fellow board (archived)",
  restore: "Moved back to the review queue",
};

function useModeration(onDone?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (v: { action: Action; jobId: string; note: string | null }) =>
      runAction(v.action, v.jobId, v.note),
    onSuccess: (_data, v) => {
      toast.success(SUCCESS[v.action]);
      queryClient.invalidateQueries({ queryKey: ["admin"] });
      queryClient.invalidateQueries({ queryKey: ["fellow"] });
      onDone?.();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
}

const NOTE_COPY: Record<
  Exclude<Action, "approve">,
  { title: string; body: string; button: string }
> = {
  reject: {
    title: "Reject this role",
    body: "It will not be shown to Fellows. Rediscovery will not bring it back.",
    button: "Reject",
  },
  archive: {
    title: "Remove from the board",
    body: "The role is archived and disappears from the Fellow board.",
    button: "Archive",
  },
  restore: {
    title: "Return to review",
    body: "The role goes back to Pending Review. It is not published until approved again.",
    button: "Restore",
  },
};

function NoteDialog({
  job,
  action,
  open,
  onOpenChange,
}: {
  job: BoardJob;
  action: Exclude<Action, "approve">;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const [note, setNote] = useState("");
  const mutation = useModeration(() => onOpenChange(false));
  const copy = NOTE_COPY[action];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display">{copy.title}</DialogTitle>
          <DialogDescription>
            {job.title} · {job.company ?? "Employer not stated"}. {copy.body}
          </DialogDescription>
        </DialogHeader>
        <div>
          <label htmlFor={`${action}-note`} className="text-sm font-medium">
            Note (optional, kept in the review history)
          </label>
          <Textarea
            id={`${action}-note`}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="mt-1"
            rows={3}
          />
        </div>
        <DialogFooter>
          <Button variant="ghost" className="rounded-full" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            className="rounded-full"
            disabled={mutation.isPending}
            onClick={() => mutation.mutate({ action, jobId: job.id, note })}
          >
            {mutation.isPending ? "Saving…" : copy.button}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Buttons shown on admin cards and in the detail drawer, depending on the role's status. */
export function ModerationActions({
  job,
  size = "sm",
}: {
  job: BoardJob;
  size?: "sm" | "default";
}) {
  const [dialog, setDialog] = useState<Action | null>(null);
  const [editing, setEditing] = useState(false);
  // One click publishes: the administrator's Approve is the human check (client decision, 16 Dec).
  const approve = useModeration();
  const status = job.status;
  const close = (o: boolean) => !o && setDialog(null);

  return (
    <>
      {status === "pending" && (
        <>
          <Button
            size={size}
            className="rounded-full bg-spring text-ink hover:bg-spring/80"
            disabled={approve.isPending}
            onClick={() => approve.mutate({ action: "approve", jobId: job.id, note: null })}
          >
            <Check className="size-4" />
            {approve.isPending ? "Publishing…" : "Approve"}
          </Button>
          <Button
            size={size}
            variant="outline"
            className="rounded-full"
            onClick={() => setDialog("reject")}
          >
            <X className="size-4" />
            Reject
          </Button>
        </>
      )}
      {status === "published" && (
        <Button
          size={size}
          variant="outline"
          className="rounded-full"
          onClick={() => setDialog("archive")}
        >
          <Archive className="size-4" />
          Remove from Board
        </Button>
      )}
      {(status === "rejected" || status === "archived" || status === "expired") && (
        <Button
          size={size}
          variant="outline"
          className="rounded-full"
          onClick={() => setDialog("restore")}
        >
          <RotateCcw className="size-4" />
          Restore
        </Button>
      )}
      <Button
        size={size}
        variant="ghost"
        className="rounded-full"
        onClick={() => setEditing(true)}
        aria-label={`Edit ${job.title}`}
      >
        <Pencil className="size-4" />
        Edit
      </Button>
      {editing && <JobEditorDialog jobId={job.id} open onOpenChange={setEditing} />}
      {dialog && dialog !== "approve" && (
        <NoteDialog job={job} action={dialog} open onOpenChange={close} />
      )}
    </>
  );
}
