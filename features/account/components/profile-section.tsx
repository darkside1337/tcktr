import type { Ref } from "react";
import { useTranslations } from "next-intl";
import { InlineNotice } from "@/components/shared/inline-notice";
import { FormErrorSummary } from "@/components/shared/form-error-summary";
import { SettingsSection } from "@/components/shared/settings-section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type {
  AvatarActionState,
  UpdateProfileActionState,
} from "@/features/account/actions";
import { AvatarField } from "./avatar-field";
import { SignInAction } from "./sign-in-action";

const FORM_ID = "account-profile-form";
const DISPLAY_NAME_ID = "account-display-name";
const DISPLAY_NAME_HELP_ID = "account-display-name-help";
const DISPLAY_NAME_ERROR_ID = "account-display-name-error";

export type ProfileSectionViewProps = {
  displayName: string;
  email: string;
  avatarUrl: string | null;
  profileState?: UpdateProfileActionState;
  avatarState?: AvatarActionState;
  profilePending?: boolean;
  avatarPending?: boolean;
  uploadsOff?: boolean;
  formAction?: React.ComponentProps<"form">["action"];
  onDisplayNameChange?: (value: string) => void;
  onFileSelected?: (file: File) => void;
  onRetryAvatar?: () => void;
  onRemoveAvatar?: () => void;
  summaryRef?: Ref<HTMLDivElement>;
};

function SessionExpired({ next, notice }: { next: string; notice: string }) {
  return (
    <InlineNotice
      tone="warning"
      title={notice}
      action={<SignInAction next={next} />}
    />
  );
}

export function ProfileSectionView({
  displayName,
  email,
  avatarUrl,
  profileState = { status: "idle" },
  avatarState = { status: "idle" },
  profilePending = false,
  avatarPending = false,
  uploadsOff = false,
  formAction,
  onDisplayNameChange,
  onFileSelected,
  onRetryAvatar,
  onRemoveAvatar,
  summaryRef,
}: ProfileSectionViewProps) {
  const t = useTranslations("Account");
  const common = useTranslations("Common");
  const validation =
    profileState.status === "error" && profileState.code === "validation"
      ? profileState
      : null;
  const profileSession =
    profileState.status === "error" && profileState.code === "unauthenticated"
      ? profileState
      : null;
  const profileFailure =
    profileState.status === "error" &&
    profileState.code !== "validation" &&
    profileState.code !== "unauthenticated"
      ? profileState
      : null;
  const avatarSession =
    avatarState.status === "error" && avatarState.code === "unauthenticated"
      ? avatarState
      : null;
  const avatarFailure =
    avatarState.status === "error" && avatarState.code !== "unauthenticated"
      ? avatarState
      : null;
  // A success left over from an earlier action must not sit next to a newer error.
  const hasError =
    profileState.status === "error" || avatarState.status === "error";
  const saved =
    !hasError &&
    (profileState.status === "success" || avatarState.status === "success");
  const displayNameError = validation?.fieldErrors.displayName;
  const describedBy = `${DISPLAY_NAME_HELP_ID}${
    displayNameError ? ` ${DISPLAY_NAME_ERROR_ID}` : ""
  }`;

  return (
    <SettingsSection
      title={t("profile.title")}
      footer={
        <Button
          type="submit"
          form={FORM_ID}
          disabled={profilePending || Boolean(profileSession)}
          className="pointer-coarse:h-11"
        >
          {t("profile.save")}
        </Button>
      }
    >
      {saved ? (
        <InlineNotice tone="success" title={t("profile.savedTitle")}>
          {t("profile.savedBody")}
        </InlineNotice>
      ) : null}

      {profileSession ? (
        <SessionExpired next="/account" notice={profileSession.notice} />
      ) : null}

      {validation ? (
        <FormErrorSummary
          ref={summaryRef}
          notice={displayNameError ?? validation.notice}
          links={
            displayNameError
              ? [
                  {
                    href: `#${DISPLAY_NAME_ID}`,
                    label: t("profile.displayName"),
                  },
                ]
              : []
          }
        />
      ) : null}

      {profileFailure ? (
        <InlineNotice tone="error" title={profileFailure.notice} />
      ) : null}

      {avatarSession ? (
        <SessionExpired next="/account" notice={avatarSession.notice} />
      ) : null}

      {avatarFailure ? (
        <InlineNotice
          tone="error"
          title={t(
            avatarFailure.operation === "remove"
              ? "profile.avatarRemoveFailureTitle"
              : "profile.avatarFailureTitle",
          )}
          action={
            avatarFailure.code === "forbidden" ? undefined : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onRetryAvatar}
              >
                {common("actions.tryAgain")}
              </Button>
            )
          }
        >
          {t(
            avatarFailure.operation === "remove"
              ? "profile.avatarRemoveFailureBody"
              : "profile.avatarFailureBody",
          )}
        </InlineNotice>
      ) : null}

      <form
        id={FORM_ID}
        action={formAction}
        noValidate
        className="flex flex-col gap-4"
      >
        <AvatarField
          displayName={displayName}
          avatarUrl={avatarUrl}
          uploadsOff={uploadsOff}
          pending={avatarPending}
          onFileSelected={onFileSelected}
          onRemove={onRemoveAvatar}
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <Label htmlFor={DISPLAY_NAME_ID}>{t("profile.displayName")}</Label>
            <Input
              id={DISPLAY_NAME_ID}
              name="displayName"
              value={displayName}
              autoComplete="name"
              dir="auto"
              aria-invalid={displayNameError ? true : undefined}
              aria-describedby={describedBy}
              onChange={(event) => onDisplayNameChange?.(event.target.value)}
            />
            <p
              id={DISPLAY_NAME_HELP_ID}
              className="text-[13px] leading-5 text-muted-foreground"
            >
              {t("profile.displayNameHelp")}
            </p>
            {displayNameError ? (
              <p
                id={DISPLAY_NAME_ERROR_ID}
                role="alert"
                className="text-[13px] leading-5 text-destructive"
              >
                {displayNameError}
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="account-verified-email">
              {t("profile.verifiedEmail")}
            </Label>
            <Input
              id="account-verified-email"
              type="email"
              value={email}
              readOnly
              dir="ltr"
              aria-readonly="true"
              className="read-only:bg-surface-container read-only:text-muted-foreground"
            />
          </div>
        </div>
      </form>
    </SettingsSection>
  );
}
