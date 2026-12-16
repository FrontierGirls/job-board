import { BadgeCheck, MapPin, Sparkles } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";

import { FrontierLogo } from "@/components/app/brand";
import { cn } from "@/lib/utils";

/**
 * Split-screen sign-in: a calm form column on the left and a bold, branded panel on the right
 * (stacked as a short hero band on small screens). Everything shown in the panel is true of the
 * board: the role categories and locations are the agreed search criteria, and every role is
 * checked by the programme team before Fellows see it.
 */
export function SignInLayout({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="grid min-h-dvh bg-background lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
      <Hero className="lg:order-2" />

      <main className="relative flex flex-col px-6 pb-10 pt-8 sm:px-10 lg:min-h-dvh lg:px-16 lg:py-12 xl:px-24">
        <Wordmark className="hidden lg:flex" />

        <div className="mx-auto flex w-full max-w-[26rem] flex-1 flex-col justify-center lg:py-12">
          <div className="animate-rise">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-spring/50 px-3 py-1 text-xs font-semibold text-ink">
              <span className="size-1.5 rounded-full bg-ink" aria-hidden />
              Fellows and programme team
            </span>
            <h1 className="mt-5 font-display text-[2.5rem] font-bold leading-[1.02] tracking-[-0.03em] text-ink sm:text-5xl">
              {title}
            </h1>
            <p className="mt-3 max-w-sm text-[0.95rem] leading-[1.7] text-muted-foreground">
              {subtitle}
            </p>
          </div>
          <div className="animate-rise mt-8 [animation-delay:90ms]">{children}</div>
        </div>

        {footer && (
          <div className="mx-auto mt-8 w-full max-w-[26rem] text-xs leading-[1.7] text-muted-foreground lg:mx-0 lg:mt-0 lg:max-w-none">
            {footer}
          </div>
        )}
      </main>
    </div>
  );
}

function Wordmark({ className, light = false }: { className?: string; light?: boolean }) {
  return (
    <div className={cn("flex-col items-start gap-2", className)}>
      <FrontierLogo tone={light ? "light" : "dark"} />
      <p className={cn("text-xs", light ? "text-white/60" : "text-muted-foreground")}>
        Women into Frontier Tech Fellowship
      </p>
    </div>
  );
}

const CATEGORIES: { label: string; className: string; tilt: string; delay: string }[] = [
  {
    label: "AI Adoption & Implementation",
    className: "bg-spring text-ink",
    tilt: "-3deg",
    delay: "0s",
  },
  { label: "Automation", className: "bg-sunshine text-ink", tilt: "2deg", delay: "-2.2s" },
  {
    label: "Digital Transformation",
    className: "bg-aqua text-ink",
    tilt: "-1.5deg",
    delay: "-4.1s",
  },
  { label: "Data & Analytics", className: "bg-bubblegum text-ink", tilt: "3deg", delay: "-1.3s" },
  { label: "AI Governance", className: "bg-white text-ink", tilt: "-2deg", delay: "-5.4s" },
];

function Hero({ className }: { className?: string }) {
  return (
    <section
      aria-label="About Frontier Jobs"
      className={cn(
        "relative isolate overflow-hidden bg-signin-hero text-white",
        "px-6 pb-10 pt-8 sm:px-10",
        "lg:sticky lg:top-0 lg:m-3 lg:h-[calc(100dvh-1.5rem)] lg:rounded-[2rem] lg:px-14 lg:py-12",
        className,
      )}
    >
      {/* Grain over the glows: depth without an image. */}
      <div
        aria-hidden
        className="grain pointer-events-none absolute inset-0 -z-10 opacity-[0.16] mix-blend-overlay"
      />
      <div
        aria-hidden
        className="absolute inset-x-0 bottom-0 -z-10 h-1.5 bg-brand-gradient lg:hidden"
      />

      <div className="flex h-full flex-col">
        <Wordmark light className="flex lg:hidden" />

        <div className="mt-8 lg:mt-auto">
          <h2 className="max-w-[16ch] font-display text-[2rem] font-bold leading-[1.02] tracking-[-0.03em] sm:text-5xl xl:text-[4.25rem]">
            Your next move in{" "}
            <span className="relative isolate inline-block whitespace-nowrap">
              <span
                aria-hidden
                className="absolute inset-x-[-0.1em] bottom-[-0.04em] -z-10 h-[0.22em] -rotate-1 rounded-full bg-bubblegum"
              />
              frontier tech
            </span>
            , <span className="whitespace-nowrap">hand‑picked.</span>
          </h2>
          <p className="mt-4 max-w-md text-sm leading-[1.7] text-white/75 sm:text-base">
            Entry-to-mid-level roles in AI adoption, implementation, automation and digital
            transformation, found for the Fellowship and checked by the team before they reach you.
          </p>
        </div>

        {/* Floating collage (large screens): the board's real categories, locations and promise. */}
        <div aria-hidden className="relative mt-10 hidden h-72 xl:block">
          <ul className="absolute inset-0">
            {CATEGORIES.map((c, i) => (
              <li
                key={c.label}
                className={cn(
                  "animate-float absolute whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold shadow-float",
                  c.className,
                )}
                style={
                  {
                    "--tilt": c.tilt,
                    animationDelay: c.delay,
                    left: ["0%", "56%", "14%", "64%", "6%"][i],
                    top: ["4%", "0%", "40%", "24%", "78%"][i],
                  } as CSSProperties
                }
              >
                {c.label}
              </li>
            ))}
          </ul>
          <div
            className="animate-float absolute bottom-0 right-0 w-64 rounded-2xl bg-white p-4 text-ink shadow-float"
            style={{ "--tilt": "1.5deg", animationDelay: "-3s" } as CSSProperties}
          >
            <p className="flex items-center gap-2 text-sm font-semibold">
              <BadgeCheck className="size-4 text-ink" />
              Checked by a person
            </p>
            <p className="mt-1 text-xs leading-[1.6] text-muted-foreground">
              Every role is reviewed by the programme team before it goes on the board.
            </p>
          </div>
        </div>

        {/* Compact chips (small screens). */}
        <ul className="mt-6 flex flex-wrap gap-2 xl:hidden" aria-label="Role areas">
          {CATEGORIES.slice(0, 4).map((c) => (
            <li
              key={c.label}
              className={cn("rounded-full px-3 py-1 text-xs font-semibold", c.className)}
            >
              {c.label}
            </li>
          ))}
        </ul>

        <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-white/70 lg:text-sm xl:mt-10">
          <span className="inline-flex items-center gap-1.5">
            <MapPin className="size-3.5" aria-hidden />
            London · North West England · Remote (UK)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Sparkles className="size-3.5" aria-hidden />
            New searches every day
          </span>
        </div>
      </div>
    </section>
  );
}
