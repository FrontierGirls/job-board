import { Copy, RotateCcw } from "lucide-react";
import { useEffect, useId, useState, type ComponentType } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

/**
 * An editable weekly draft. It starts from the generated text; the administrator can change
 * anything before copying it. Edits are kept in this browser (per draft, per set of roles) until
 * they press Reset, so closing the tab does not lose them. Nothing is ever sent from here.
 */
export function DraftEditor({
  title,
  icon: Icon,
  tone,
  generated,
  storageKey,
  hint,
}: {
  title: string;
  icon: ComponentType<{ className?: string }>;
  tone: string;
  generated: string;
  storageKey: string;
  hint?: string;
}) {
  const id = useId();
  const [text, setText] = useState(generated);
  useEffect(() => {
    const saved = typeof window === "undefined" ? null : window.localStorage.getItem(storageKey);
    setText(saved ?? generated);
  }, [storageKey, generated]);
  const edited = text !== generated;

  const update = (value: string) => {
    setText(value);
    try {
      if (value === generated) window.localStorage.removeItem(storageKey);
      else window.localStorage.setItem(storageKey, value);
    } catch {
      // Storage full or blocked: the edit still works for this visit.
    }
  };

  return (
    <div className="flex flex-col overflow-hidden rounded-2xl border bg-card shadow-card">
      <div className={cn("flex flex-wrap items-center justify-between gap-2 px-4 py-3", tone)}>
        <h3 className="inline-flex items-center gap-2 font-semibold text-ink">
          <Icon className="size-4" />
          <label htmlFor={id}>{title}</label>
          {edited && (
            <span className="rounded-full bg-card/80 px-2 py-0.5 text-[11px] font-medium">
              Edited
            </span>
          )}
        </h3>
        <div className="flex gap-2">
          {edited && (
            <Button
              size="sm"
              variant="ghost"
              className="rounded-full bg-card/60 hover:bg-card"
              onClick={() => {
                update(generated);
                toast.success("Back to the generated draft");
              }}
            >
              <RotateCcw className="size-4" />
              Reset
            </Button>
          )}
          <Button
            size="sm"
            className="rounded-full"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(text);
                toast.success("Copied to clipboard");
              } catch {
                toast.error("Could not copy. Select the text and copy it yourself.");
              }
            }}
          >
            <Copy className="size-4" />
            Copy
          </Button>
        </div>
      </div>
      <Textarea
        id={id}
        value={text}
        onChange={(e) => update(e.target.value)}
        spellCheck
        aria-describedby={`${id}-hint`}
        className="min-h-[420px] flex-1 resize-y rounded-none border-0 font-mono text-xs leading-relaxed focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ink"
      />
      <p id={`${id}-hint`} className="border-t px-4 py-2 text-xs text-muted-foreground">
        {hint ?? "Edit freely before copying."} {text.length.toLocaleString("en-GB")} characters.
      </p>
    </div>
  );
}
