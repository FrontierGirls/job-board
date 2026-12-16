"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Refreshes server data every few seconds while `active` (e.g. a run is in progress). */
export function AutoRefresh({ active, seconds = 10 }: { active: boolean; seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => router.refresh(), seconds * 1000);
    return () => window.clearInterval(id);
  }, [active, seconds, router]);
  return active ? <span className="sr-only" role="status">This page updates automatically while discovery runs.</span> : null;
}
