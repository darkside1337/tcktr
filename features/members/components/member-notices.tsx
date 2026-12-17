import { InlineNotice } from "../../../components/shared/inline-notice";
import { buttonVariants } from "../../../components/ui/button";
import { MEMBER_CHANGED_CONFLICT } from "./member-action-copy";

export type MemberNotice =
  { kind: "success"; title: string; body: string } | { kind: "conflict" };

export function MemberNoticesView({
  notice,
  reloadHref,
}: {
  notice: MemberNotice | null;
  reloadHref: string;
}) {
  if (!notice) return null;

  if (notice.kind === "success") {
    return (
      <InlineNotice tone="success" title={notice.title}>
        {notice.body}
      </InlineNotice>
    );
  }

  return (
    <InlineNotice
      tone="warning"
      panel
      title={MEMBER_CHANGED_CONFLICT.title}
      action={
        <a href={reloadHref} className={buttonVariants()}>
          {MEMBER_CHANGED_CONFLICT.action}
        </a>
      }
    >
      {MEMBER_CHANGED_CONFLICT.body}
    </InlineNotice>
  );
}
