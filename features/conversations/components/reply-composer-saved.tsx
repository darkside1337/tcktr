import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { cn } from "cn";
import { AlertGlyph } from "@/components/shared/inline-notice";
import { StateSurface } from "@/components/shared/state-surface";
import { buttonVariants } from "@/components/ui/button";
import { BIDI_ISOLATE } from "@/lib/i18n/bidi";
import { formatSavedAtLocalParts } from "@/lib/i18n/format";
import { isRtlLocale } from "@/lib/i18n/locale";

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
  /**
   * Which surface owns the saved reply. Staff replies speak about a ticket
   * (تذكرة, feminine); customer request replies speak about a request (طلب,
   * masculine). The English copy is identical for both.
   */
  surface?: "ticket" | "request";
};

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
  surface = "ticket",
}: ReplyComposerExpiredProps) {
  const t = useTranslations("Conversations.saved");
  const locale = useLocale();
  const rtl = isRtlLocale(locale);
  // Client-only after expiry, so format in the browser's local timezone:
  // the saver's wall-clock time, not UTC.
  const savedParts = savedAt ? formatSavedAtLocalParts(savedAt, locale) : null;
  const savedLine = savedParts ? t("savedAt", savedParts) : null;

  return (
    <section
      data-reply-expired
      aria-label={t("sectionLabel")}
      className="border-t border-border p-4 md:p-6"
    >
      <StateSurface
        size="inline"
        icon="lock"
        title={t("title")}
        explanation={t(
          surface === "request" ? "requestExplanation" : "explanation",
        )}
        actions={
          <>
            <Link href={signInHref} className={buttonVariants()}>
              {t("signIn")}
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
        className="mx-auto mt-6 w-full max-w-[670px] rounded-xl border border-border bg-card p-4 text-start"
      >
        <h3 className="text-[13px] leading-5 font-semibold text-foreground">
          {t("titleLabel")}
        </h3>
        <p
          data-saved-reply-not-sent
          className="mt-3 hidden items-start gap-2 rounded-lg bg-muted px-3 py-2 text-[13px] leading-5 text-muted-foreground md:flex"
        >
          <AlertGlyph className="mt-0.5 shrink-0 text-muted-foreground" />
          <span>
            <span className="font-medium text-foreground">
              {t("notSentLabel")}
            </span>{" "}
            {t("notSentBody")}
          </span>
        </p>
        <p
          dir={rtl ? "auto" : undefined}
          className={cn(
            "mt-2 whitespace-pre-wrap text-base leading-[1.65] text-foreground",
            BIDI_ISOLATE,
          )}
        >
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
