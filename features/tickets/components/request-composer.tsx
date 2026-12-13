import type { KeyboardEvent, ReactNode, Ref } from "react";
import { Button } from "../../../components/ui/button";
import { Textarea } from "../../../components/ui/textarea";

export type RequestComposerProps = {
  draft?: string;
  pending?: boolean;
  bodyError?: string;
  notice?: ReactNode;
  onDraftChange?: (value: string) => void;
  onKeyDown?: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  textareaRef?: Ref<HTMLTextAreaElement>;
};

// The customer's live composer at the foot of P-11. The client wrapper owns
// the draft, the idempotency key and the action state; this view is static so
// it can be rendered without a browser.
export function RequestComposer({
  draft = "",
  pending = false,
  bodyError,
  notice,
  onDraftChange,
  onKeyDown,
  textareaRef,
}: RequestComposerProps) {
  return (
    <section
      data-request-composer
      aria-label="Reply"
      className="rounded-xl border border-border bg-card"
    >
      <div className="p-3">
        <Textarea
          ref={textareaRef}
          id="reply-body"
          rows={4}
          value={draft}
          onChange={(event) => onDraftChange?.(event.target.value)}
          onKeyDown={onKeyDown}
          aria-label="Write a reply"
          aria-invalid={bodyError ? true : undefined}
          aria-describedby={bodyError ? "request-reply-body-error" : undefined}
          placeholder="Write a reply…"
          className="min-h-24 text-base"
        />
        {bodyError ? (
          <p
            id="request-reply-body-error"
            role="alert"
            className="mt-2 text-[13px] leading-5 text-error"
          >
            {bodyError}
          </p>
        ) : null}
      </div>
      {notice ? <div className="px-3 pb-3">{notice}</div> : null}
      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border px-3 py-2">
        <Button
          type="submit"
          disabled={pending}
          className="[@media(pointer:coarse)]:h-11"
        >
          {pending ? "Sending reply" : "Send reply"}
        </Button>
      </div>
    </section>
  );
}
