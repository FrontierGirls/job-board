import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { requestPasswordReset } from "../actions";

export const metadata: Metadata = { title: "Reset password" };

export default function ForgotPasswordPage() {
  return (
    <>
      <h1 className="mb-1 text-xl font-bold">Reset your password</h1>
      <p className="mb-5 text-sm text-ink-muted">We will email you a link to choose a new password.</p>
      <ActionForm action={requestPasswordReset} className="space-y-4">
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input className="input" id="email" name="email" type="email" autoComplete="email" required />
        </div>
        <SubmitButton className="btn btn-primary w-full" pendingText="Sending…">Send reset link</SubmitButton>
      </ActionForm>
      <p className="mt-4 text-center text-sm"><Link className="link" href="/login">Back to sign in</Link></p>
    </>
  );
}
