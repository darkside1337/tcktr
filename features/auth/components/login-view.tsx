import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { AuthCard } from "@/components/shared/auth-card";
import { AuthShell } from "@/components/shared/auth-shell";
import { GoogleButton } from "@/components/shared/google-button";
import {
  InlineNotice,
  type InlineNoticeTone,
} from "@/components/shared/inline-notice";
import { ACCOUNT_DELETED_LOGIN_REASON } from "@/features/account/domain";
import type { MessageKey } from "@/lib/i18n/message-key";

const LOGIN_REASONS = [
  "provider-error",
  "session-expired",
  "rate-limited",
  "cancelled",
  ACCOUNT_DELETED_LOGIN_REASON,
] as const;

export type LoginReason = (typeof LOGIN_REASONS)[number];

type ReasonCopy = {
  tone: InlineNoticeTone;
  title: MessageKey;
  body: MessageKey;
  action: MessageKey;
};

const REASON_COPY: Record<LoginReason, ReasonCopy> = {
  "provider-error": {
    tone: "error",
    title: "Auth.login.reasons.provider-error.title",
    body: "Auth.login.reasons.provider-error.body",
    action: "Auth.login.reasons.provider-error.action",
  },
  "session-expired": {
    tone: "warning",
    title: "Auth.login.reasons.session-expired.title",
    body: "Auth.login.reasons.session-expired.body",
    action: "Auth.login.reasons.session-expired.action",
  },
  "rate-limited": {
    tone: "warning",
    title: "Auth.login.reasons.rate-limited.title",
    body: "Auth.login.reasons.rate-limited.body",
    action: "Auth.login.reasons.rate-limited.action",
  },
  cancelled: {
    tone: "warning",
    title: "Auth.login.reasons.cancelled.title",
    body: "Auth.login.reasons.cancelled.body",
    action: "Auth.login.reasons.cancelled.action",
  },
  [ACCOUNT_DELETED_LOGIN_REASON]: {
    tone: "success",
    title: "Auth.login.reasons.account-deleted.title",
    body: "Auth.login.reasons.account-deleted.body",
    action: "Auth.login.reasons.account-deleted.action",
  },
};

export function parseLoginReason(
  value: string | string[] | undefined,
): LoginReason | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  return LOGIN_REASONS.find((reason) => reason === raw);
}

function isUnsafeNextPath(value: string): boolean {
  return (
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.includes("\\") ||
    /[\u0000-\u001f]/.test(value)
  );
}

// Only a same-origin relative path may survive a round trip through the
// provider. Protocol-relative, backslash and control forms are rejected both
// literally and after percent-decoding.
export function resolveNextPath(
  value: string | string[] | null | undefined,
): string | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw) {
    return undefined;
  }
  let current = raw;
  for (;;) {
    if (isUnsafeNextPath(current)) {
      return undefined;
    }
    let decoded: string;
    try {
      decoded = decodeURIComponent(current);
    } catch {
      return undefined;
    }
    if (decoded === current) {
      return raw;
    }
    current = decoded;
  }
}

type LoginViewProps = {
  reason?: LoginReason;
  next?: string;
  languageSwitcher?: ReactNode;
};

export function LoginView({ reason, next, languageSwitcher }: LoginViewProps) {
  const t = useTranslations();
  const notice = reason ? REASON_COPY[reason] : undefined;

  return (
    <AuthShell actions={languageSwitcher}>
      <AuthCard
        title={t("Auth.login.title")}
        lead={t("Auth.login.lead")}
        footer={
          <p className="text-[13px] leading-5 text-muted-foreground">
            {t("Auth.login.footer")}
          </p>
        }
      >
        {notice ? (
          <InlineNotice tone={notice.tone} title={t(notice.title)}>
            {t(notice.body)}
          </InlineNotice>
        ) : null}
        <GoogleButton
          label={notice ? t(notice.action) : t("Auth.login.continueWithGoogle")}
          next={next}
        />
      </AuthCard>
    </AuthShell>
  );
}
