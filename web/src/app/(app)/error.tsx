"use client";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div role="alert" className="card mx-auto max-w-lg p-6 text-center">
      <h1 className="text-lg font-bold">Something went wrong</h1>
      <p className="mt-2 text-sm text-ink-muted">
        The page could not load. Try again; if it keeps happening, contact the Girls Talk team.
        {error.digest ? <span className="mt-1 block text-xs">Reference: {error.digest}</span> : null}
      </p>
      <button className="btn btn-primary mt-4" onClick={() => reset()}>Try again</button>
    </div>
  );
}
