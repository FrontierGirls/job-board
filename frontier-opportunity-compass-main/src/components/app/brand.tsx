import { cn } from "@/lib/utils";

/**
 * The Frontier wordmark (from frontiertraining.co, saved in public/brand) with a "Jobs" tag.
 * Black on light surfaces; on dark surfaces (`tone="light"`) the brand-gradient version, so it never
 * blends into the background.
 */
export function FrontierLogo({
  tone = "dark",
  className,
  showTag = true,
}: {
  tone?: "dark" | "light";
  className?: string;
  showTag?: boolean;
}) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <img
        src={
          tone === "light" ? "/brand/frontier-logo-colour.svg" : "/brand/frontier-logo-black.svg"
        }
        alt="Frontier"
        width={281}
        height={100}
        className="h-7 w-auto sm:h-8"
      />
      {showTag && (
        <span
          className={cn(
            // Hidden on the narrowest phones so the header controls never overlap it.
            "hidden rounded-full px-2 py-0.5 font-display min-[360px]:inline text-[0.7rem] font-semibold uppercase tracking-[0.08em]",
            tone === "light" ? "bg-spring text-ink" : "bg-ink text-spring",
          )}
        >
          Jobs
        </span>
      )}
    </span>
  );
}
