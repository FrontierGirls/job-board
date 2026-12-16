import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Copy,
  KeyRound,
  Link2,
  MailPlus,
  Search,
  ShieldCheck,
  ShieldOff,
  Trash2,
  UserCheck,
  UserX,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { EmptyState, Pill } from "@/components/app/job-ui";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  INVITATION_LABELS,
  INVITE_RESULT_LABELS,
  MAX_INVITES_PER_CALL,
  formatDateTime,
  parseEmails,
} from "@/lib/admin";
import { useAuth } from "@/lib/auth";
import type { PersonRow } from "@/lib/database.types";
import { errorMessage, functionErrorMessage } from "@/lib/errors";
import { formatDate } from "@/lib/jobs";
import { getSupabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";

/** admin_list_people(): profiles plus invitation status from Supabase Auth (admins only). */
function usePeople() {
  return useQuery({
    queryKey: ["admin", "people"],
    queryFn: async () => {
      const { data, error } = await getSupabase().rpc("admin_list_people");
      if (error) throw error;
      return (data ?? []) as PersonRow[];
    },
  });
}

type Filter = "Everyone" | "Fellows only" | "Admins" | "Invited, not joined" | "Access off";
const FILTERS: Filter[] = [
  "Everyone",
  "Fellows only",
  "Admins",
  "Invited, not joined",
  "Access off",
];

type Change =
  | { kind: "role"; person: PersonRow; to: "admin" | "fellow" }
  | { kind: "status"; person: PersonRow; to: "active" | "disabled" };

export function PeoplePanel() {
  const people = usePeople();
  const { profile } = useAuth();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("Everyone");
  const [change, setChange] = useState<Change | null>(null);
  const [deleting, setDeleting] = useState<PersonRow | null>(null);
  const [linkFor, setLinkFor] = useState<PersonRow | null>(null);

  const all = useMemo(() => people.data ?? [], [people.data]);
  const visible = useMemo(() => {
    const term = q.trim().toLowerCase();
    return all.filter((p) => {
      if (term && !`${p.email} ${p.full_name ?? ""}`.toLowerCase().includes(term)) return false;
      if (filter === "Fellows only") return p.role === "fellow";
      if (filter === "Admins") return p.role === "admin";
      if (filter === "Invited, not joined") return p.invitation === "invited";
      if (filter === "Access off") return p.status === "disabled";
      return true;
    });
  }, [all, q, filter]);

  const count = (f: (p: PersonRow) => boolean) => all.filter(f).length;

  return (
    <>
      <div className="mb-4 rounded-xl bg-aqua/30 px-4 py-3 text-sm">
        Access is invite-only. Everyone gets the Fellow job board; admins also get this admin area
        and can switch between the two at the top of the page. The platform stores only an email
        address, an optional name and a role: no CVs, programme records or CRM data.{" "}
        {people.data && (
          <strong>
            {count((p) => p.status === "active")} with access ·{" "}
            {count((p) => p.role === "admin" && p.status === "active")} also admins ·{" "}
            {count((p) => p.invitation === "invited")} invited, not joined yet
          </strong>
        )}
      </div>

      <InviteCard />

      <div className="mt-8 mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter people">
          {FILTERS.map((f) => (
            <Button
              key={f}
              size="sm"
              variant="outline"
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
              className={cn(
                "h-8 rounded-full",
                filter === f && "border-ink bg-aqua text-ink hover:bg-aqua/80",
              )}
            >
              {f}
            </Button>
          ))}
        </div>
        <div className="relative lg:w-72">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search name or email…"
            aria-label="Search people"
            className="h-9 rounded-full pl-9"
          />
        </div>
      </div>

      {people.isLoading ? (
        <p className="text-sm text-muted-foreground">Loading people…</p>
      ) : people.isError ? (
        <EmptyState title="Could not load people" body={errorMessage(people.error)} />
      ) : visible.length === 0 ? (
        <EmptyState title="Nobody matches" body="Try a different search or filter." />
      ) : (
        <ul
          aria-label="People with access"
          className="divide-y overflow-hidden rounded-2xl border bg-card shadow-card"
        >
          {visible.map((p) => (
            <li
              key={p.id}
              className="flex flex-col gap-3 px-4 py-3 md:flex-row md:items-center md:justify-between"
            >
              <div className="min-w-0">
                <p className="font-medium">
                  {p.full_name || p.email}
                  {p.id === profile?.id && (
                    <span className="ml-2 text-xs text-muted-foreground">(you)</span>
                  )}
                </p>
                {p.full_name && <p className="text-xs text-muted-foreground">{p.email}</p>}
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <Pill className={p.role === "admin" ? "bg-bubblegum/60 text-ink" : "bg-muted"}>
                    {p.role === "admin" ? "Admin + Fellow" : "Fellow"}
                  </Pill>
                  {p.status === "disabled" && (
                    <Pill className="bg-destructive text-destructive-foreground">Access off</Pill>
                  )}
                  <Pill
                    className={cn(
                      "text-ink",
                      p.invitation === "joined"
                        ? "bg-spring/60"
                        : p.invitation === "invited"
                          ? "bg-sunshine/70"
                          : "bg-muted",
                    )}
                  >
                    {INVITATION_LABELS[p.invitation] ?? p.invitation}
                  </Pill>
                  <span className="text-xs text-muted-foreground">
                    {p.invitation === "joined"
                      ? `Last sign-in ${formatDateTime(p.last_sign_in_at)}`
                      : p.invited_at
                        ? `Invited ${formatDate(p.invited_at)}`
                        : `Added ${formatDate(p.created_at)}`}
                  </span>
                </div>
              </div>
              {p.id !== profile?.id && (
                <div className="flex shrink-0 flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    className="rounded-full"
                    onClick={() =>
                      setChange({
                        kind: "role",
                        person: p,
                        to: p.role === "admin" ? "fellow" : "admin",
                      })
                    }
                  >
                    {p.role === "admin" ? (
                      <ShieldOff className="size-4" />
                    ) : (
                      <ShieldCheck className="size-4" />
                    )}
                    {p.role === "admin" ? "Remove Admin Access" : "Give Admin Access"}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className={cn(
                      "rounded-full",
                      p.status === "active" && "border-destructive/50 text-destructive",
                    )}
                    onClick={() =>
                      setChange({
                        kind: "status",
                        person: p,
                        to: p.status === "active" ? "disabled" : "active",
                      })
                    }
                  >
                    {p.status === "active" ? (
                      <UserX className="size-4" />
                    ) : (
                      <UserCheck className="size-4" />
                    )}
                    {p.status === "active" ? "Turn Off Access" : "Restore Access"}
                  </Button>
                  {p.status === "active" && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="rounded-full"
                      onClick={() => setLinkFor(p)}
                    >
                      {p.invitation === "joined" ? (
                        <KeyRound className="size-4" />
                      ) : (
                        <Link2 className="size-4" />
                      )}
                      {p.invitation === "joined" ? "Password Reset Link" : "New Invitation Link"}
                    </Button>
                  )}
                  {p.status === "disabled" && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="rounded-full border-destructive/50 text-destructive"
                      onClick={() => setDeleting(p)}
                    >
                      <Trash2 className="size-4" />
                      Delete Permanently
                    </Button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {change && <ConfirmChange change={change} onClose={() => setChange(null)} />}
      {deleting && <ConfirmDelete person={deleting} onClose={() => setDeleting(null)} />}
      {linkFor && <PersonLinkDialog person={linkFor} onClose={() => setLinkFor(null)} />}
    </>
  );
}

const CHANGE_COPY = {
  admin: {
    title: "Give admin access?",
    body: "They keep their Fellow access and can also review and publish roles and manage sources, settings and people. They switch between Fellow View and Admin View at the top of the page.",
    button: "Give admin access",
    done: "now has Fellow and admin access.",
  },
  fellow: {
    title: "Remove admin access?",
    body: "They keep their Fellow access to the job board but can no longer use the admin area.",
    button: "Remove admin access",
    done: "now has Fellow access only.",
  },
  disabled: {
    title: "Turn off access?",
    body: "They will be signed out of the board on their next request and cannot see any roles. Their account is kept, so you can restore access later.",
    button: "Turn off access",
    done: "can no longer access the board.",
  },
  active: {
    title: "Restore access?",
    body: "They will be able to sign in and see the board again.",
    button: "Restore access",
    done: "has access again.",
  },
} as const;

/**
 * Role and access changes go through admin_set_user_role / admin_set_user_status, which also refuse
 * to remove or disable the last active administrator or let an admin disable themselves.
 */
function ConfirmChange({ change, onClose }: { change: Change; onClose: () => void }) {
  const queryClient = useQueryClient();
  const copy = CHANGE_COPY[change.to];
  const who = change.person.full_name || change.person.email;
  const mutation = useMutation({
    mutationFn: async () => {
      const supabase = getSupabase();
      const { error } =
        change.kind === "role"
          ? await supabase.rpc("admin_set_user_role", {
              p_user_id: change.person.id,
              p_role: change.to,
            })
          : await supabase.rpc("admin_set_user_status", {
              p_user_id: change.person.id,
              p_status: change.to,
            });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(`${who} ${copy.done}`);
      queryClient.invalidateQueries({ queryKey: ["admin", "people"] });
      onClose();
    },
    onError: (err) => toast.error(errorMessage(err), { duration: 10000 }),
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display">{copy.title}</DialogTitle>
          <DialogDescription>
            <strong>{who}</strong>
            {change.person.full_name ? ` (${change.person.email})` : ""}. {copy.body}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="ghost" className="rounded-full" onClick={onClose}>
            Cancel
          </Button>
          <Button
            className={cn(
              "rounded-full",
              change.to === "disabled"
                ? "bg-destructive text-destructive-foreground hover:bg-destructive/90"
                : "bg-spring text-ink hover:bg-spring/80",
            )}
            disabled={mutation.isPending}
            onClick={() => mutation.mutate()}
          >
            {mutation.isPending ? "Saving…" : copy.button}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Permanent deletion through the delete-user Edge Function (admins only). It removes the account
 * and email address from Supabase Auth; only possible after access has been turned off.
 */
function ConfirmDelete({ person, onClose }: { person: PersonRow; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [typed, setTyped] = useState("");
  const matches = typed.trim().toLowerCase() === person.email.toLowerCase();
  const mutation = useMutation({
    mutationFn: async () => {
      const { error } = await getSupabase().functions.invoke("delete-user", {
        method: "POST",
        body: { user_id: person.id },
      });
      if (error) throw new Error(await functionErrorMessage(error));
    },
    onSuccess: () => {
      toast.success(`${person.email} was deleted permanently.`);
      queryClient.invalidateQueries({ queryKey: ["admin", "people"] });
      onClose();
    },
    onError: (err) => toast.error(errorMessage(err), { duration: 10000 }),
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display">Delete permanently?</DialogTitle>
          <DialogDescription>
            This removes <strong>{person.email}</strong> and their account for good, including the
            roles they marked as applied. It cannot be undone. To give them access again later, you
            would send a new invitation.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1">
          <label htmlFor="delete-confirm" className="text-sm font-medium">
            Type the email address to confirm
          </label>
          <Input
            id="delete-confirm"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            autoComplete="off"
            placeholder={person.email}
          />
        </div>
        <DialogFooter>
          <Button variant="ghost" className="rounded-full" onClick={onClose}>
            Cancel
          </Button>
          <Button
            className="rounded-full bg-destructive text-destructive-foreground hover:bg-destructive/90"
            disabled={!matches || mutation.isPending}
            onClick={() => mutation.mutate()}
          >
            <Trash2 className="size-4" />
            {mutation.isPending ? "Deleting…" : "Delete permanently"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type InviteResult = { email: string; status: string; message?: string };

/** Sends Supabase Auth invitations through the invite-users Edge Function (admins only). */
function InviteCard() {
  const queryClient = useQueryClient();
  const [emails, setEmails] = useState("");
  const [role, setRole] = useState<"fellow" | "admin">("fellow");
  const [name, setName] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [results, setResults] = useState<InviteResult[]>([]);
  const list = parseEmails(emails);

  const invite = useMutation({
    mutationFn: async () => {
      const { data, error } = await getSupabase().functions.invoke("invite-users", {
        method: "POST",
        body: { emails: list, role, full_name: list.length === 1 ? name : "" },
      });
      if (error) throw new Error(await functionErrorMessage(error));
      return ((data as { results?: InviteResult[] })?.results ?? []) as InviteResult[];
    },
    onSuccess: (r) => {
      setResults(r);
      const sent = r.filter((x) => x.status === "invited").length;
      toast.success(`${sent} invitation${sent === 1 ? "" : "s"} sent`);
      if (sent > 0) setEmails("");
      queryClient.invalidateQueries({ queryKey: ["admin", "people"] });
    },
    onError: (err) => setProblem(errorMessage(err)),
  });

  const [link, setLink] = useState<AccessLink | null>(null);
  const createLink = useMutation({
    mutationFn: () =>
      createAccessLink({ type: "invite", email: list[0] ?? "", role, full_name: name.trim() }),
    onSuccess: (r) => {
      setLink(r);
      setEmails("");
      setName("");
      queryClient.invalidateQueries({ queryKey: ["admin", "people"] });
    },
    onError: (err) => setProblem(errorMessage(err)),
  });

  const submitLink = () => {
    setResults([]);
    setLink(null);
    if (list.length !== 1) return setProblem("Enter one email address to create a link.");
    setProblem(null);
    createLink.mutate();
  };

  const submit = () => {
    setLink(null);
    setResults([]);
    if (list.length === 0) return setProblem("Add at least one email address.");
    if (list.length > MAX_INVITES_PER_CALL)
      return setProblem(`Invite at most ${MAX_INVITES_PER_CALL} people at a time.`);
    setProblem(null);
    invite.mutate();
  };

  return (
    <section
      aria-labelledby="invite-heading"
      className="rounded-2xl border bg-card p-5 shadow-card"
    >
      <h2 id="invite-heading" className="font-display text-lg font-semibold">
        Invite Fellows or administrators
      </h2>
      <p className="mt-1 mb-4 text-sm text-muted-foreground">
        Two ways to invite. <strong>Send Email Invitations</strong> emails each person a link to set
        their password; this needs custom email (SMTP) set up before inviting a cohort.{" "}
        <strong>Create Invitation Link</strong> sends nothing: you copy a one-time link for one
        person and share it with them privately.
      </p>
      <div className="grid gap-3 md:grid-cols-[2fr_1fr]">
        <div className="space-y-1">
          <label htmlFor="invite-emails" className="text-sm font-medium">
            Email addresses
          </label>
          <Textarea
            id="invite-emails"
            value={emails}
            onChange={(e) => setEmails(e.target.value)}
            placeholder={"one@example.com\ntwo@example.com"}
            className="min-h-28 font-mono text-sm"
          />
          <p className="text-xs text-muted-foreground">
            One per line or separated by commas. Up to {MAX_INVITES_PER_CALL} at a time.
            {list.length > 0 && ` ${list.length} address${list.length === 1 ? "" : "es"}.`}
          </p>
        </div>
        <div className="space-y-3">
          <div className="space-y-1">
            <label htmlFor="invite-role" className="text-sm font-medium">
              Access
            </label>
            <Select value={role} onValueChange={(v) => setRole(v as "fellow" | "admin")}>
              <SelectTrigger id="invite-role">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="fellow">Fellow (job board only)</SelectItem>
                <SelectItem value="admin">Fellow + Administrator (both views)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <label htmlFor="invite-name" className="text-sm font-medium">
              Name (optional, single invite only)
            </label>
            <Input
              id="invite-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={list.length > 1}
              autoComplete="off"
            />
          </div>
        </div>
      </div>
      {role === "admin" && (
        <p className="mt-3 rounded-lg bg-sunshine/50 px-3 py-2 text-sm">
          They get both views: the Fellow job board (including &quot;Did you apply?&quot; tracking)
          and the admin area to publish roles and manage sources, settings and people.
        </p>
      )}
      {problem && (
        <p role="alert" className="mt-3 rounded-lg bg-bubblegum/30 px-3 py-2 text-sm">
          {problem}
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button
          className="rounded-full bg-spring text-ink hover:bg-spring/80"
          disabled={invite.isPending || createLink.isPending}
          onClick={submit}
        >
          <MailPlus className="size-4" />
          {invite.isPending ? "Sending…" : "Send Email Invitations"}
        </Button>
        <Button
          variant="outline"
          className="rounded-full"
          disabled={invite.isPending || createLink.isPending || list.length > 1}
          onClick={submitLink}
        >
          <Link2 className="size-4" />
          {createLink.isPending ? "Creating…" : "Create Invitation Link"}
        </Button>
      </div>
      {list.length > 1 && (
        <p className="mt-2 text-xs text-muted-foreground">
          Invitation links are made one person at a time.
        </p>
      )}
      {link && <LinkResult link={link} onDone={() => setLink(null)} />}
      <div aria-live="polite">
        {results.length > 0 && (
          <ul className="mt-4 divide-y rounded-xl border text-sm">
            {results.map((r) => (
              <li key={r.email} className="flex justify-between gap-3 px-3 py-2">
                <span className="truncate">{r.email}</span>
                <span
                  className={cn(
                    r.status === "invited"
                      ? "font-medium"
                      : r.status === "already_registered"
                        ? "text-muted-foreground"
                        : "text-destructive",
                  )}
                >
                  {INVITE_RESULT_LABELS[r.status] ?? r.status}
                  {r.message ? `: ${r.message}` : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

type AccessLink = { type: "invite" | "recovery"; email: string; link: string };

/**
 * create-access-link Edge Function (admins only, checked on the server): a one-time link to the
 * app's /auth/confirm page that leads to Choose a password. No email is sent. The link is only kept
 * in memory here, never stored or logged.
 */
async function createAccessLink(
  body:
    | { type: "invite"; email: string; role?: "fellow" | "admin"; full_name?: string }
    | { type: "recovery"; user_id: string },
): Promise<AccessLink> {
  const { data, error } = await getSupabase().functions.invoke("create-access-link", {
    method: "POST",
    body,
  });
  if (error) throw new Error(await functionErrorMessage(error));
  return data as AccessLink;
}

function LinkResult({ link, onDone }: { link: AccessLink; onDone: () => void }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link.link);
      toast.success("Link copied. Share it only with " + link.email + ".");
    } catch {
      toast.error("Could not copy. Select the link and copy it yourself.");
    }
  };
  const what = link.type === "invite" ? "Invitation link" : "Password reset link";
  return (
    <div
      role="status"
      className="mt-4 space-y-3 rounded-xl border border-spring bg-spring/15 p-4 text-sm"
    >
      <p>
        <strong>{what}</strong> for <strong>{link.email}</strong>
      </p>
      <div className="flex gap-2">
        <Input
          readOnly
          value={link.link}
          aria-label={what}
          onFocus={(e) => e.currentTarget.select()}
          className="font-mono text-xs"
        />
        <Button className="shrink-0 rounded-full bg-ink text-white hover:bg-ink/90" onClick={copy}>
          <Copy className="size-4" />
          Copy
        </Button>
      </div>
      <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
        <li>
          Send it privately to {link.email} only (a direct message or your own email). Anyone with
          the link can use it.
        </li>
        <li>
          It works once and expires after 24 hours. Creating another link for them replaces this
          one.
        </li>
        <li>
          {link.type === "invite"
            ? "Opening it lets them choose a password and go straight to the job board."
            : "Opening it lets them choose a new password; their old password stops working."}
        </li>
      </ul>
      <Button variant="ghost" size="sm" className="rounded-full" onClick={onDone}>
        Done, hide the link
      </Button>
    </div>
  );
}

/** Row action: a fresh invitation link (not joined yet) or a password reset link (joined). */
function PersonLinkDialog({ person, onClose }: { person: PersonRow; onClose: () => void }) {
  const queryClient = useQueryClient();
  const joined = person.invitation === "joined";
  const who = person.full_name || person.email;
  const [link, setLink] = useState<AccessLink | null>(null);
  const mutation = useMutation({
    mutationFn: () =>
      joined
        ? createAccessLink({ type: "recovery", user_id: person.id })
        : createAccessLink({ type: "invite", email: person.email }),
    onSuccess: (r) => {
      setLink(r);
      queryClient.invalidateQueries({ queryKey: ["admin", "people"] });
    },
    onError: (err) => toast.error(errorMessage(err), { duration: 10000 }),
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-display">
            {joined ? "Create a password reset link?" : "Create a new invitation link?"}
          </DialogTitle>
          <DialogDescription>
            For <strong>{who}</strong>
            {person.full_name ? ` (${person.email})` : ""}.{" "}
            {joined
              ? "Use this when they cannot sign in. The link lets them choose a new password. No email is sent."
              : "Use this when their invitation has expired or did not arrive. Any earlier link stops working. No email is sent."}
          </DialogDescription>
        </DialogHeader>
        {link ? (
          <LinkResult link={link} onDone={onClose} />
        ) : (
          <DialogFooter>
            <Button variant="ghost" className="rounded-full" onClick={onClose}>
              Cancel
            </Button>
            <Button
              className="rounded-full bg-spring text-ink hover:bg-spring/80"
              disabled={mutation.isPending}
              onClick={() => mutation.mutate()}
            >
              {joined ? <KeyRound className="size-4" /> : <Link2 className="size-4" />}
              {mutation.isPending ? "Creating…" : "Create link"}
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
