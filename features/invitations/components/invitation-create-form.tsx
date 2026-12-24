"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { SettingsSection } from "@/components/shared/settings-section";
import { InlineNotice } from "@/components/shared/inline-notice";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  createInvitationAction,
  type CreateInvitationActionState,
} from "@/features/invitations/actions";
import {
  createInvitationInputSchema,
  fieldErrorsFromIssues,
  resolveFieldErrors,
  type InvitationFieldErrors,
  type InvitationRole,
} from "@/features/invitations/schemas";
import { INVITATION_ROLES } from "@/features/invitations/domain/invitation";
import { ROLE_LABEL_KEYS } from "@/lib/permissions/roles";
import { useInvitationsPanel } from "./invitations-panel";

const INITIAL_STATE: CreateInvitationActionState = { status: "idle" };
const FORM_ID = "invitation-create-form";
const EMAIL_ID = "invitation-email";
const EMAIL_ERROR_ID = "invitation-email-error";
const ROLE_ID = "invitation-role";
const ROLE_ERROR_ID = "invitation-role-error";
const ROLE_HINT_ID = "invitation-role-hint";

// The create form is a client leaf. It validates through the shared schema
// before the action, keeps the values on failure and hands a created link to
// the panel instead of rendering a second copy of its own.
export function InvitationCreateForm({
  organizationId,
}: {
  organizationId: string;
}) {
  const t = useTranslations();
  const roleItems: { value: InvitationRole; label: string }[] =
    INVITATION_ROLES.map((value) => ({
      value,
      label: t(ROLE_LABEL_KEYS[value]),
    }));
  const { showIssuedLink } = useInvitationsPanel();
  const [state, formAction, pending] = useActionState(
    async (prev: CreateInvitationActionState, formData: FormData) => {
      const result = await createInvitationAction(prev, formData);
      if (result.status === "success") {
        showIssuedLink({
          id: result.invitation.id,
          kind: "created",
          link: result.link,
          email: result.invitation.email,
          role: result.invitation.role,
        });
      }
      return result;
    },
    INITIAL_STATE,
  );
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<InvitationRole>("customer");
  const [clientErrors, setClientErrors] = useState<InvitationFieldErrors>({});
  const [clientNotice, setClientNotice] = useState<string | null>(null);

  const serverFieldErrors: InvitationFieldErrors =
    state.status === "error" ? state.fieldErrors : {};
  const hasClientErrors = Object.keys(clientErrors).length > 0;
  const fieldErrors = hasClientErrors ? clientErrors : serverFieldErrors;
  const notice =
    clientNotice ??
    (state.status === "error" && !fieldErrors.email && !fieldErrors.role
      ? state.notice
      : null);

  function handleEmailChange(event: React.ChangeEvent<HTMLInputElement>) {
    setEmail(event.target.value);
    setClientErrors({});
    setClientNotice(null);
  }

  function handleRoleChange(value: unknown) {
    if (typeof value === "string") {
      setRole(value as InvitationRole);
    }
    setClientErrors({});
    setClientNotice(null);
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    setClientNotice(null);

    const parsed = createInvitationInputSchema.safeParse({ email, role });
    if (!parsed.success) {
      event.preventDefault();
      const codes = fieldErrorsFromIssues(parsed.error.issues);
      setClientErrors(resolveFieldErrors(t, codes));
      if (Object.keys(codes).length === 0) {
        setClientNotice(t("Invitations.Validation.checkDetails"));
      }
      return;
    }

    setClientErrors({});
  }

  return (
    <SettingsSection
      title={t("Invitations.create.title")}
      description={t("Invitations.create.description")}
      footer={
        <Button
          type="submit"
          form={FORM_ID}
          disabled={pending}
          className="w-full sm:w-auto [@media(pointer:coarse)]:h-11"
        >
          {pending
            ? t("Invitations.create.pending")
            : t("Invitations.create.submit")}
        </Button>
      }
    >
      <form
        id={FORM_ID}
        action={formAction}
        onSubmit={handleSubmit}
        noValidate
        className="flex flex-col gap-4"
      >
        <input type="hidden" name="organizationId" value={organizationId} />

        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor={EMAIL_ID}>
              {t("Invitations.create.emailLabel")}
            </Label>
            <Input
              id={EMAIL_ID}
              name="email"
              type="email"
              value={email}
              onChange={handleEmailChange}
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              aria-invalid={fieldErrors.email ? true : undefined}
              aria-describedby={fieldErrors.email ? EMAIL_ERROR_ID : undefined}
              className="[@media(pointer:coarse)]:h-11"
            />
            {fieldErrors.email ? (
              <p
                id={EMAIL_ERROR_ID}
                role="alert"
                className="text-[13px] leading-5 text-destructive"
              >
                {fieldErrors.email}
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-1">
            <div className="flex flex-col gap-2">
              <Label htmlFor={ROLE_ID}>
                {t("Invitations.create.roleLabel")}
              </Label>
              <Select
                name="role"
                items={roleItems}
                value={role}
                onValueChange={handleRoleChange}
              >
                <SelectTrigger
                  id={ROLE_ID}
                  aria-invalid={fieldErrors.role ? true : undefined}
                  aria-describedby={
                    fieldErrors.role
                      ? `${ROLE_HINT_ID} ${ROLE_ERROR_ID}`
                      : ROLE_HINT_ID
                  }
                  className="w-full [@media(pointer:coarse)]:h-11"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {roleItems.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>
            <p
              id={ROLE_HINT_ID}
              className="text-[13px] leading-5 text-muted-foreground"
            >
              {t("Invitations.create.roleHint")}
            </p>
            {fieldErrors.role ? (
              <p
                id={ROLE_ERROR_ID}
                role="alert"
                className="text-[13px] leading-5 text-destructive"
              >
                {fieldErrors.role}
              </p>
            ) : null}
          </div>
        </div>
      </form>

      {notice ? <InlineNotice tone="error" title={notice} /> : null}
    </SettingsSection>
  );
}
