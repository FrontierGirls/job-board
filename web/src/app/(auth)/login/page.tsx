import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Notice } from "@/components/ui";
import { signIn } from "../actions";

export const metadata: Metadata = { title: "Sign in" };

const ERRORS: Record<string, string> = {
  disabled: "Your access has been switched off. Contact the Girls Talk team if this is a mistake.",
  link: "That link is invalid or has expired. Request a new one below.",
};

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { next, error, reset } = await searchParams;
  const nextPath = typeof next === "string" ? next : "/";
  return (
    <>
      <h1 className="mb-1 text-xl font-bold">Sign in</h1>
      <p className="mb-5 text-sm text-ink-muted">Use the email your invitation was sent to.</p>
      {typeof error === "string" && ERRORS[error] ? <div className="mb-4"><Notice tone="bad">{ERRORS[error]}</Notice></div> : null}
      {reset === "1" ? <div className="mb-4"><Notice tone="ok">Password updated. Sign in with your new password.</Notice></div> : null}
      <ActionForm action={signIn} className="space-y-4">
        <input type="hidden" name="next" value={nextPath} />
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input className="input" id="email" name="email" type="email" autoComplete="email" required />
        </div>
        <div>
          <label className="label" htmlFor="password">Password</label>
          <input className="input" id="password" name="password" type="password" autoComplete="current-password" required />
        </div>
        <SubmitButton className="btn btn-primary w-full" pendingText="Signing in…">Sign in</SubmitButton>
      </ActionForm>
      <p className="mt-4 text-center text-sm">
        <Link className="link" href="/forgot-password">Forgotten your password?</Link>
      </p>
    </>
  );
}
