import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Archive, Check, Copy, Pencil, RotateCcw, Trash2, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { DuplicateCompareDialog, isPossibleDuplicate } from "@/components/app/duplicates";
import { JobEditorDialog } from "@/components/app/job-editor";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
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
import { isDeletable, type BoardJob } from "@/lib/jobs";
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

/**
 * Confirms, then deletes closed roles from the admin portal via admin_delete_jobs. The rows stay in
 * the database, so discovery never re-adds them and their review history is kept.
 */
export function DeleteJobsDialog({
  jobs,
  open,
  onOpenChange,
  onDeleted,
}: {
  jobs: BoardJob[];
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onDeleted?: () => void;
}) {
  const queryClient = useQueryClient();
  const ids = jobs.filter(isDeletable).map((j) => j.id);
  const one = ids.length === 1 ? jobs.find((j) => j.id === ids[0]) : null;
  const mutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await getSupabase().rpc("admin_delete_jobs", { p_job_ids: ids });
      if (error) throw error;
      return data as { deleted: number; skipped: number };
    },
    onSuccess: (r) => {
      toast.success(
        r.deleted === 1
          ? "Role deleted from the portal."
          : `${r.deleted} roles deleted from the portal.`,
      );
      queryClient.invalidateQueries({ queryKey: ["admin"] });
      onOpenChange(false);
      onDeleted?.();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="font-display">
            {one ? "Delete this role?" : `Delete ${ids.length} roles?`}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {one ? `${one.title} · ${one.company ?? "Employer not stated"}. ` : ""}
            {one ? "It disappears" : "They disappear"} from the admin portal to free up your lists.
            {one ? " It stays" : " They stay"} in the database, so discovery will not add{" "}
            {one ? "it" : "them"} again and the review history is kept. Fellows are not affected.
            This cannot be undone from the portal.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="rounded-full">Cancel</AlertDialogCancel>
          <AlertDialogAction
            className="rounded-full bg-destructive text-white hover:bg-destructive/90"
            disabled={mutation.isPending || ids.length === 0}
            onClick={(ev) => {
              ev.preventDefault();
              mutation.mutate();
            }}
          >
            {mutation.isPending ? "Deleting…" : one ? "Delete Role" : `Delete ${ids.length} Roles`}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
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
  const [deleting, setDeleting] = useState(false);
  const [comparing, setComparing] = useState(false);
  // One click publishes: the administrator's Approve is the human check (client decision, 16 Dec).
  // A role flagged as a possible duplicate shows the existing role side by side first.
  const approve = useModeration(() => setComparing(false));
  const flagged = isPossibleDuplicate(job);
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
            onClick={() =>
              flagged
                ? setComparing(true)
                : approve.mutate({ action: "approve", jobId: job.id, note: null })
            }
          >
            <Check className="size-4" />
            {approve.isPending ? "Publishing…" : "Approve"}
          </Button>
          {flagged && (
            <Button
              size={size}
              variant="outline"
              className="rounded-full border-sunshine bg-sunshine/40 hover:bg-sunshine/70"
              onClick={() => setComparing(true)}
            >
              <Copy className="size-4" />
              Compare
            </Button>
          )}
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
      {isDeletable(job) && (
        <Button
          size={size}
          variant="ghost"
          className="rounded-full text-destructive hover:bg-destructive/10 hover:text-destructive focus-visible:ring-destructive/40 active:bg-destructive/15"
          onClick={() => setDeleting(true)}
          aria-label={`Delete ${job.title}`}
        >
          <Trash2 className="size-4" />
          Delete
        </Button>
      )}
      {deleting && <DeleteJobsDialog jobs={[job]} open onOpenChange={setDeleting} />}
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
      {comparing && (
        <DuplicateCompareDialog
          job={job}
          open
          onOpenChange={setComparing}
          approving={approve.isPending}
          onApprove={() => approve.mutate({ action: "approve", jobId: job.id, note: null })}
        />
      )}
      {dialog && dialog !== "approve" && (
        <NoteDialog job={job} action={dialog} open onOpenChange={close} />
      )}
    </>
  );
}
