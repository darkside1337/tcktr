import Link from "next/link";
import { AlertGlyph } from "../../../components/shared/inline-notice";
import { StateSurface } from "../../../components/shared/state-surface";
import { buttonVariants } from "../../../components/ui/button";

type ReplyComposerExpiredProps = {
  draft: string;
  signInHref: string;
  destinationHref: string;
  destinationLabel: string;
  /**
   * When the draft was saved (ISO timestamp), rendered as
   * `Saved {date} at {time}` under the draft. Optional: callers that cannot
   * yet supply the save time omit the line. The live wrappers capture it when
   * the session-expired transition happens (see the wave notes).
   */
  savedAt?: string;
};

// Client-only after expiry, so format in the browser's local timezone:
// the saver's wall-clock time, not UTC.
const savedAtDayFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
});

const savedAtTimeFormatter = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

function formatSavedAt(value: string): string | null {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  const day = savedAtDayFormatter.format(date);
  const time = savedAtTimeFormatter.format(date);
  return `Saved ${day} at ${time}`;
}

// P-22 session expiry mid-reply. The composer cannot send without a session,
// so it is replaced by the framed state: the preserved draft is shown as a
// read-only card (with a desktop-only "Not sent" strip) and the person can
// sign back in to the same URL or leave for their own list.
export function ReplyComposerExpired({
  draft,
  signInHref,
  destinationHref,
  destinationLabel,
  savedAt,
}: ReplyComposerExpiredProps) {
  const savedLine = savedAt ? formatSavedAt(savedAt) : null;

  return (
    <section
      data-reply-expired
      aria-label="Reply"
      className="border-t border-border p-4 md:p-6"
    >
      <StateSurface
        size="inline"
        icon="lock"
        title="Your session ended"
        explanation="Sign in to send your reply. You will come back to this ticket."
        actions={
          <>
            <Link href={signInHref} className={buttonVariants()}>
              Sign in again
            </Link>
            <Link
              href={destinationHref}
              className={buttonVariants({ variant: "outline" })}
            >
              {destinationLabel}
            </Link>
          </>
        }
      />
      <div
        data-saved-reply
        className="mx-auto mt-6 w-full max-w-[670px] rounded-xl border border-border bg-card p-4 text-left"
      >
        <h3 className="text-[13px] leading-5 font-semibold text-foreground">
          Saved reply
        </h3>
        <p
          data-saved-reply-not-sent
          className="mt-3 hidden items-start gap-2 rounded-lg bg-muted px-3 py-2 text-[13px] leading-5 text-muted-foreground md:flex"
        >
          <AlertGlyph className="mt-0.5 shrink-0 text-muted-foreground" />
          <span>
            <span className="font-medium text-foreground">Not sent</span> This
            reply was saved when your session ended.
          </span>
        </p>
        <p className="mt-2 whitespace-pre-wrap text-base leading-[1.65] text-foreground">
          {draft}
        </p>
        {savedAt && savedLine ? (
          <p className="mt-2 text-[13px] leading-5 text-muted-foreground">
            <time dateTime={savedAt} className="tabular-nums">
              {savedLine}
            </time>
          </p>
        ) : null}
      </div>
    </section>
  );
}
