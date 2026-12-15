import type { ReactNode } from "react";
import { InlineNotice } from "../../../components/shared/inline-notice";
import { ATTACHMENT_SESSION_EXPIRED_COPY } from "./attachment-copy";

const NOTICE_LINK =
  "font-medium text-foreground underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

// The composer-level notice when an attachment action finds no session: a
// sign-in link in the existing notice slot, never a dead-end file row.
export function AttachmentSessionNotice({
  signInHref,
}: {
  signInHref: string;
}): ReactNode {
  return (
    <InlineNotice tone="error" title={ATTACHMENT_SESSION_EXPIRED_COPY}>
      <a href={signInHref} className={NOTICE_LINK}>
        Sign in
      </a>
    </InlineNotice>
  );
}
