import { AuthCard } from "@/components/shared/auth-card";
import { AuthShell } from "@/components/shared/auth-shell";
import { GoogleButton } from "@/components/shared/google-button";
import {
  InlineNotice,
  type InlineNoticeTone,
} from "@/components/shared/inline-notice";
import { ACCOUNT_DELETED_LOGIN_REASON } from "@/features/account/domain";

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
  title: string;
  body: string;
  action: string;
};

const REASON_COPY: Record<LoginReason, ReasonCopy> = {
  "provider-error": {
    tone: "error",
    title: "Google could not complete the sign-in.",
    body: "Nothing was saved. Try again with Google, or use a different account.",
    action: "Try again with Google",
  },
  "session-expired": {
    tone: "warning",
    title: "Your session expired.",
    body: "Sign in again to continue where you left off.",
    action: "Continue with Google",
  },
  "rate-limited": {
    tone: "warning",
    title: "Too many sign-in attempts.",
    body: "Wait a moment, then continue with Google.",
    action: "Try again with Google",
  },
  cancelled: {
    tone: "warning",
    title: "Sign-in was cancelled.",
    body: "Nothing was saved. Continue with Google when you are ready.",
    action: "Continue with Google",
  },
  [ACCOUNT_DELETED_LOGIN_REASON]: {
    tone: "success",
    title: "Account deleted",
    body: "You have been signed out. Your history stays with your tickets, shown as Deleted User.",
    action: "Continue with Google",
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
};

export function LoginView({ reason, next }: LoginViewProps) {
  const notice = reason ? REASON_COPY[reason] : undefined;

  return (
    <AuthShell>
      <AuthCard
        title="Sign in"
        lead="Continue with the Google account you use for work."
        footer={
          <p className="text-[13px] leading-5 text-muted-foreground">
            Signing in creates an account if you do not have one.
          </p>
        }
      >
        {notice ? (
          <InlineNotice tone={notice.tone} title={notice.title}>
            {notice.body}
          </InlineNotice>
        ) : null}
        <GoogleButton
          label={notice?.action ?? "Continue with Google"}
          next={next}
        />
      </AuthCard>
    </AuthShell>
  );
}
