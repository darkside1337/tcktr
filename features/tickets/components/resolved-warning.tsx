import { TriangleAlert } from "lucide-react";

// The resolved-state warning pinned directly above the composer. It is the
// frame's quiet band, not a card: a surface-container fill, the 12px radius and
// the warning glyph, carrying the two Copy contract lines exactly.
export function ResolvedWarning() {
  return (
    <div
      data-resolved-warning
      className="flex min-h-11 items-start gap-2 rounded-xl bg-muted px-4 py-2"
    >
      <TriangleAlert
        aria-hidden="true"
        strokeWidth={1.5}
        className="mt-0.5 size-4 shrink-0 text-muted-foreground"
      />
      <div className="min-w-0">
        <p className="text-[13px] leading-5 font-medium text-foreground">
          Replying reopens this request
        </p>
        <p className="text-[13px] leading-5 text-muted-foreground">
          Your reply moves it back to Open.
        </p>
      </div>
    </div>
  );
}
