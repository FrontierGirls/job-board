import type { Metadata } from "next";
import { SetPasswordForm } from "./set-password-form";

export const metadata: Metadata = { title: "Choose a password" };

export default function SetPasswordPage() {
  return (
    <>
      <h1 className="mb-1 text-xl font-bold">Choose a password</h1>
      <p className="mb-5 text-sm text-ink-muted">At least 10 characters. You will use it with your email to sign in.</p>
      <SetPasswordForm />
    </>
  );
}
