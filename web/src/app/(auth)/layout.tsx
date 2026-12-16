import type { ReactNode } from "react";
import { Brand } from "@/components/brand";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main id="main" className="flex flex-1 items-center justify-center px-4 py-16">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex justify-center"><Brand /></div>
        <div className="card p-6 shadow-sm">{children}</div>
        <p className="mt-6 text-center text-xs text-ink-muted">
          For Women into Frontier Tech Fellows and the Girls Talk team. Access is by invitation.
        </p>
      </div>
    </main>
  );
}
