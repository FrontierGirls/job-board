import type { ReactNode } from "react";
import { FLAG_LABELS, RUN_STATUS_LABELS, STATUS_LABELS } from "@/lib/backend/labels";

type Tone = "neutral" | "brand" | "ok" | "warn" | "bad" | "info";

const TONES: Record<Tone, string> = {
  neutral: "bg-canvas text-ink-muted border-line",
  brand: "bg-brand-soft text-brand-strong border-brand/20",
  ok: "bg-ok-soft text-ok border-ok/20",
  warn: "bg-warn-soft text-warn border-warn/20",
  bad: "bg-bad-soft text-bad border-bad/20",
  info: "bg-info-soft text-info border-info/20",
};

export function Badge({ tone = "neutral", children, title }: { tone?: Tone; children: ReactNode; title?: string }) {
  return (
    <span title={title} className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${TONES[tone]}`}>
      {children}
    </span>
  );
}

const JOB_STATUS_TONE: Record<string, Tone> = {
  pending: "warn", published: "ok", rejected: "bad", archived: "neutral", expired: "neutral",
};

export function JobStatusBadge({ status }: { status: string }) {
  return <Badge tone={JOB_STATUS_TONE[status] ?? "neutral"}>{STATUS_LABELS[status] ?? status}</Badge>;
}

const RUN_TONE: Record<string, Tone> = {
  queued: "info", running: "info", completed: "ok", partial_failure: "warn", failed: "bad",
  success: "ok", skipped: "neutral",
};

export function RunStatusBadge({ status }: { status: string }) {
  return <Badge tone={RUN_TONE[status] ?? "neutral"}>{RUN_STATUS_LABELS[status] ?? status.replace("_", " ")}</Badge>;
}

export function FlagBadges({ flags }: { flags: string[] }) {
  if (!flags?.length) return null;
  return (
    <span className="flex flex-wrap gap-1">
      {flags.map((f) => (
        <Badge key={f} tone={f === "link_broken" ? "bad" : "warn"} title={FLAG_LABELS[f]?.help}>
          {FLAG_LABELS[f]?.label ?? f}
        </Badge>
      ))}
    </span>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-ink">{title}</h1>
        {description ? <p className="mt-1 max-w-2xl text-sm text-ink-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center gap-2 px-6 py-12 text-center">
      <p className="text-base font-semibold text-ink">{title}</p>
      {children ? <div className="max-w-md text-sm text-ink-muted">{children}</div> : null}
    </div>
  );
}

export function Notice({ tone = "info", children }: { tone?: Tone; children: ReactNode }) {
  return <div className={`rounded-lg border px-4 py-3 text-sm ${TONES[tone]}`}>{children}</div>;
}

export function Stat({ label, value, href, tone }: { label: string; value: ReactNode; href?: string; tone?: Tone }) {
  const body = (
    <>
      <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{label}</p>
      <p className={`mt-1 text-3xl font-bold ${tone === "warn" ? "text-warn" : tone === "bad" ? "text-bad" : "text-ink"}`}>{value}</p>
    </>
  );
  return href ? (
    <a href={href} className="card block p-4 hover:border-brand/40">{body}</a>
  ) : (
    <div className="card p-4">{body}</div>
  );
}

export function Field({ label, htmlFor, hint, children }: { label: string; htmlFor: string; hint?: string; children: ReactNode }) {
  return (
    <div>
      <label className="label" htmlFor={htmlFor}>{label}</label>
      {children}
      {hint ? <p className="hint">{hint}</p> : null}
    </div>
  );
}

export function SelectOptions({ options, includeBlank }: { options: Record<string, string>; includeBlank?: string }) {
  return (
    <>
      {includeBlank !== undefined ? <option value="">{includeBlank}</option> : null}
      {Object.entries(options).map(([value, text]) => (
        <option key={value} value={value}>{text}</option>
      ))}
    </>
  );
}
