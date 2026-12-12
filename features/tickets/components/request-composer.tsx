import { Button } from "../../../components/ui/button";
import { Textarea } from "../../../components/ui/textarea";

const REASON_ID = "request-composer-reason";

// The customer's composer is structurally present but disabled until S-05
// makes replying live. It is never hidden and never shipped inert-but-enabled.
export function RequestComposer() {
  return (
    <section
      data-request-composer
      aria-label="Reply"
      className="rounded-xl border border-border bg-card"
    >
      <div className="p-3">
        <Textarea
          id="reply-body"
          rows={4}
          disabled
          aria-label="Write a reply"
          aria-describedby={REASON_ID}
          placeholder="Write a reply…"
          className="min-h-24 text-base"
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-3 py-2">
        <p
          id={REASON_ID}
          className="text-[13px] leading-5 text-muted-foreground"
        >
          Replying arrives in a later release.
        </p>
        <Button type="button" disabled>
          Send reply
        </Button>
      </div>
    </section>
  );
}
