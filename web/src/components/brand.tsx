// TEMPORARY wordmark. Replace with the official Frontier / Girls Talk logo
// (e.g. an <Image> from /public) when brand assets are supplied.
export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 font-bold tracking-tight text-ink">
      <span aria-hidden="true" className="grid h-8 w-8 place-items-center rounded-lg bg-brand text-sm text-white">F</span>
      <span>
        Frontier <span className="text-brand">Jobs</span>
        {compact ? null : <span className="sr-only"> board</span>}
      </span>
    </span>
  );
}
