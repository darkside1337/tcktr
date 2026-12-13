import Link from "next/link";
import { StateSurface } from "../../../components/shared/state-surface";
import { buttonVariants } from "../../../components/ui/button";

type ReplyComposerExpiredProps = {
  draft: string;
  signInHref: string;
  destinationHref: string;
  destinationLabel: string;
};

// P-22 session expiry mid-reply. The composer cannot send without a session,
// so it is replaced by the framed state: the preserved draft is shown as a
// read-only card and the person can sign back in to the same URL or leave for
// their own list.
export function ReplyComposerExpired({
  draft,
  signInHref,
  destinationHref,
  destinationLabel,
}: ReplyComposerExpiredProps) {
  return (
    <section
      data-reply-expired
      aria-label="Reply"
      className="border-t border-border p-4 md:p-6"
    >
      <StateSurface
        size="inline"
        icon="lock"
        title="Your session has expired"
        explanation="Sign in again and try again."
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
        <h3 className="text-[13px] leading-5 font-medium text-muted-foreground">
          Saved reply
        </h3>
        <p className="mt-2 whitespace-pre-wrap text-base leading-[1.65] text-foreground">
          {draft}
        </p>
      </div>
    </section>
  );
}
