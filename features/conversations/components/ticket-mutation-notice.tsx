import { useTranslations } from "next-intl";
import { InlineNotice } from "@/components/shared/inline-notice";
import type { TicketMutationNotice } from "@/features/tickets/schemas";

const NOTICE_LINK =
  "font-medium text-foreground underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

export type MutationNoticeReviewAttribute =
  | "data-status-review"
  | "data-priority-review"
  | "data-status-action-review"
  | "data-staff-closed-notice-review";

export type MutationNoticeProps = {
  notice: TicketMutationNotice;
  reviewHref: string;
  signInHref: string;
  reviewAttribute: MutationNoticeReviewAttribute;
};

// The conflict/session notice shared by the ticket mutation surfaces. Each
// surface keeps its own spacing and review-link selector for focus.
export function MutationNotice({
  notice,
  reviewHref,
  signInHref,
  reviewAttribute,
}: MutationNoticeProps) {
  const t = useTranslations();

  return (
    <InlineNotice title={notice.title}>
      {notice.body ? `${notice.body} ` : null}
      {notice.action === "review-latest" ? (
        <a
          {...{ [reviewAttribute]: true }}
          href={reviewHref}
          className={NOTICE_LINK}
        >
          {t("Conversations.composer.reviewLatest")}
        </a>
      ) : null}
      {notice.action === "sign-in" ? (
        <a href={signInHref} className={NOTICE_LINK}>
          {t("Common.actions.signIn")}
        </a>
      ) : null}
    </InlineNotice>
  );
}
