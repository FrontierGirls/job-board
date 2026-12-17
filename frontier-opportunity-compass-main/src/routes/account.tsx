import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowRight, Bookmark, CheckCircle2, KeyRound, LockKeyhole, LogOut } from "lucide-react";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";

import { AppHeader } from "@/components/app/app-header";
import { PreferencesForm } from "@/components/app/engagement";
import { useMyApplications } from "@/components/app/applications";
import { RequireAuth } from "@/components/app/require-auth";
import { useMySavedJobs } from "@/components/app/saved-jobs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/lib/auth";
import { errorMessage } from "@/lib/errors";
import { companyTone } from "@/lib/jobs";
import { initials } from "@/lib/names";
import { getSupabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/account")({
  head: () => ({ meta: [{ title: "Your account — Frontier Jobs" }] }),
  component: () => (
    <RequireAuth>
      <AccountPage />
    </RequireAuth>
  ),
});

function Panel({
  id,
  title,
  description,
  children,
}: {
  id?: string;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      className="scroll-mt-24 rounded-[1.5rem] border border-border/80 bg-card p-6 shadow-card sm:p-8"
    >
      <h2 className="font-display text-xl font-semibold tracking-[-0.02em]">{title}</h2>
      {description && (
        <p className="mt-1 text-sm leading-[1.7] text-muted-foreground">{description}</p>
      )}
      <div className="mt-6">{children}</div>
    </section>
  );
}

function AccountPage() {
  const { profile, isAdmin, signOut, refreshProfile } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const saved = useMySavedJobs();
  const applications = useMyApplications();
  const [name, setName] = useState(profile?.full_name ?? "");
  const [busy, setBusy] = useState(false);

  useEffect(() => setName(profile?.full_name ?? ""), [profile?.full_name]);

  const dirty = name.trim().replace(/\s+/g, " ") !== (profile?.full_name ?? "");

  const onSave = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const { error } = await getSupabase().rpc("update_my_profile", { p_full_name: name });
    setBusy(false);
    if (error) {
      toast.error(errorMessage(error));
      return;
    }
    await refreshProfile();
    toast.success("Your name has been updated.");
  };

  const onSignOut = async () => {
    await signOut();
    queryClient.clear();
    navigate({ to: "/login" });
  };

  const stats = [
    {
      label: "Saved roles",
      value: saved.data?.length,
      icon: Bookmark,
      tab: "saved" as const,
      tone: "bg-aqua",
    },
    {
      label: "Applications tracked",
      value: applications.data?.length,
      icon: CheckCircle2,
      tab: "applied" as const,
      tone: "bg-spring",
    },
  ];

  return (
    <div className="min-h-screen">
      <AppHeader current="account" />

      <main id="main-content" tabIndex={-1} className="focus:outline-none">
        <div className="relative isolate overflow-hidden bg-ink text-white">
          <div aria-hidden className="bg-signin-hero absolute inset-0 -z-10" />
          <div
            aria-hidden
            className="grain absolute inset-0 -z-10 opacity-[0.18] mix-blend-overlay"
          />
          <div className="mx-auto flex max-w-4xl flex-wrap items-center gap-5 px-4 pb-20 pt-12 sm:px-6 sm:pb-24 sm:pt-16">
            <span
              aria-hidden
              className={cn(
                "grid size-20 place-items-center rounded-[1.75rem] font-display text-2xl font-bold text-ink shadow-float",
                companyTone(profile?.email),
              )}
            >
              {initials(profile?.full_name, profile?.email)}
            </span>
            <div className="min-w-0">
              <p className="text-sm text-white/60">{isAdmin ? "Programme team" : "Fellow"}</p>
              <h1 className="truncate font-display text-4xl font-bold tracking-[-0.03em] sm:text-5xl">
                {profile?.full_name || "Your account"}
              </h1>
              <p className="mt-1 truncate text-sm text-white/70">{profile?.email}</p>
            </div>
          </div>
        </div>

        <div className="relative mx-auto -mt-12 grid max-w-4xl gap-6 px-4 pb-16 sm:px-6">
          <div className="grid gap-4 sm:grid-cols-2">
            {stats.map((s) => (
              <Link
                key={s.tab}
                to="/jobs"
                search={{ tab: s.tab }}
                className="group flex items-center gap-4 rounded-[1.5rem] border border-border/80 bg-card p-5 shadow-lift transition-transform duration-500 ease-[var(--ease-spring)] hover:-translate-y-1 hover:border-ink/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink active:scale-[0.98]"
              >
                <span
                  className={cn("grid size-12 place-items-center rounded-2xl text-ink", s.tone)}
                >
                  <s.icon className="size-5" />
                </span>
                <span className="flex-1">
                  <span className="block font-display text-3xl font-bold tracking-[-0.03em]">
                    {s.value ?? "–"}
                  </span>
                  <span className="text-sm text-muted-foreground">{s.label}</span>
                </span>
                <ArrowRight className="size-5 text-muted-foreground transition-transform duration-300 group-hover:translate-x-1" />
              </Link>
            ))}
          </div>

          <Panel title="Your details" description="This is how your name appears across the board.">
            <form onSubmit={onSave} className="grid gap-5">
              <div className="grid gap-2">
                <Label htmlFor="full-name">Name</Label>
                <Input
                  id="full-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={100}
                  autoComplete="name"
                  placeholder="Your name"
                  className="h-12 rounded-xl"
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="email">Email address</Label>
                <Input
                  id="email"
                  value={profile?.email ?? ""}
                  readOnly
                  aria-describedby="email-help"
                  className="h-12 rounded-xl bg-muted text-muted-foreground"
                />
                <p id="email-help" className="text-xs text-muted-foreground">
                  To change the email you sign in with, contact the Frontier team.
                </p>
              </div>
              <div>
                <Button
                  type="submit"
                  disabled={!dirty || busy}
                  className="h-11 rounded-full px-6 transition-transform duration-300 ease-[var(--ease-spring)] hover:-translate-y-0.5 active:scale-[0.97]"
                >
                  {busy ? "Saving…" : "Save changes"}
                </Button>
              </div>
            </form>
          </Panel>

          {!isAdmin && (
            <Panel
              id="preferences"
              title="Job preferences"
              description="Choose the kinds of roles you are looking for. Leave a group empty to see everything."
            >
              <PreferencesForm />
            </Panel>
          )}

          <Panel title="Sign-in and security">
            <div className="flex flex-wrap gap-3">
              <Button asChild variant="outline" className="h-11 rounded-full px-5">
                <Link to="/set-password">
                  <KeyRound className="size-4" />
                  Change password
                </Link>
              </Button>
              <Button variant="ghost" className="h-11 rounded-full px-5" onClick={onSignOut}>
                <LogOut className="size-4" />
                Sign out
              </Button>
            </div>
          </Panel>

          <p className="flex items-start gap-2 px-1 text-sm leading-[1.7] text-muted-foreground">
            <LockKeyhole className="mt-1 size-4 shrink-0" />
            Only you can see your saved roles, the applications you track, your preferences and your
            feedback. Other Fellows never see them, and the Frontier team sees only anonymous
            totals.
          </p>
        </div>
      </main>
    </div>
  );
}
