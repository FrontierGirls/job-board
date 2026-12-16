import type { PriorityEmployerRow } from "@/lib/database.types";

export const METHOD_LABELS: Record<string, string> = {
  adzuna: "Adzuna company search",
  reed: "Reed search (needs a Reed API key)",
  direct: "Direct feed (an employer board in Sources)",
  careers_alert: "Careers site alert",
  manual: "Manual submission",
};

export const DIRECT_LABELS: Record<PriorityEmployerRow["direct_status"], string> = {
  available: "Available",
  permission_required: "Partnership or permission required",
  not_available: "No permitted feed",
  unknown: "Not yet investigated",
};

export const ALERT_LABELS: Record<PriorityEmployerRow["alert_status"], string> = {
  required: "Needs setting up",
  set_up: "Set up",
  not_needed: "Not needed",
};

export const INTEGRATION_LABELS: Record<PriorityEmployerRow["integration_status"], string> = {
  operational: "Working",
  no_results: "Working, no current adverts",
  untested: "Not tested yet",
  not_configured: "Manual only",
  budget_limited: "Skipped: API limit reached",
  failing: "Search failing",
};

export const PROVIDER_STATUS_LABELS: Record<string, string> = {
  ok: "searched",
  company_not_recognised: "company name not recognised",
  error: "search failed",
  budget_exhausted: "skipped, API limit reached",
  not_configured: "not configured",
};

const PROVIDER_NAMES: Record<string, string> = { adzuna: "Adzuna", reed: "Reed" };

/** Coverage categories for reporting; an employer can be in more than one. */
export function coverageOf(e: Pick<PriorityEmployerRow, "methods" | "direct_status">) {
  const aggregator = e.methods.includes("adzuna") || e.methods.includes("reed");
  const direct = e.direct_status === "available" && e.methods.includes("direct");
  return {
    direct,
    aggregator,
    manual: !direct && !aggregator,
    permission: e.direct_status === "permission_required",
  };
}

export type ProviderResult = {
  provider: string;
  label: string;
  status: string;
  found: number;
  matched: number;
  mismatched: number;
};

export function providerResults(e: Pick<PriorityEmployerRow, "last_result">): ProviderResult[] {
  const raw = e.last_result;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return [];
  return Object.entries(raw).flatMap(([provider, v]) => {
    if (!v || typeof v !== "object" || Array.isArray(v)) return [];
    const r = v as Record<string, unknown>;
    return [
      {
        provider,
        label: PROVIDER_NAMES[provider] ?? provider,
        status: String(r["status"] ?? "error"),
        found: Number(r["found"] ?? 0),
        matched: Number(r["matched"] ?? 0),
        mismatched: Number(r["mismatched"] ?? 0),
      },
    ];
  });
}

export type EmployerForm = {
  id?: string | undefined;
  name: string;
  aliases: string;
  careers_url: string;
  methods: string[];
  adzuna_company: string;
  reed_keywords: string;
  direct_status: PriorityEmployerRow["direct_status"];
  direct_source_key: string;
  alert_status: PriorityEmployerRow["alert_status"];
  notes: string;
};

/** The JSON admin_upsert_priority_employer expects. */
export function employerPayload(f: EmployerForm) {
  const aliases = [
    ...new Set(
      f.aliases
        .split(/[\n,]/)
        .map((a) => a.trim())
        .filter(Boolean),
    ),
  ];
  return {
    ...(f.id ? { id: f.id } : {}),
    name: f.name.trim(),
    aliases,
    careers_url: f.careers_url.trim(),
    methods: [...new Set(f.methods)],
    adzuna_company: f.methods.includes("adzuna") ? f.adzuna_company.trim() : "",
    reed_keywords: f.methods.includes("reed") ? f.reed_keywords.trim() : "",
    direct_status: f.direct_status,
    direct_source_key: f.direct_status === "available" ? f.direct_source_key.trim() : "",
    alert_status: f.alert_status,
    notes: f.notes.trim(),
  };
}
