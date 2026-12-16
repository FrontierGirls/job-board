import Link from "next/link";

export default function NotFound() {
  return (
    <main id="main" className="mx-auto flex max-w-md flex-1 flex-col items-center justify-center gap-3 px-6 py-24 text-center">
      <h1 className="text-2xl font-bold">Page not found</h1>
      <p className="text-ink-muted">This page does not exist, or the job is no longer available.</p>
      <Link href="/" className="btn btn-primary">Go to the job board</Link>
    </main>
  );
}
