"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { InlineNotice } from "@/components/shared/inline-notice";
import { FormErrorSummary } from "@/components/shared/form-error-summary";
import { SettingsSection } from "@/components/shared/settings-section";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  updateOrganizationAction,
  type UpdateOrganizationActionState,
} from "@/features/organizations/actions";
import {
  fieldErrorsFromIssues,
  resolveFieldErrors,
  updateOrganizationInputSchema,
  type OrganizationFieldErrors,
} from "@/features/organizations/schemas";

const INITIAL_STATE: UpdateOrganizationActionState = { status: "idle" };

const FORM_ID = "organisation-settings-form";
const NAME_ID = "org-settings-name";
const SLUG_ID = "org-settings-slug";
const NAME_ERROR_ID = "org-settings-name-error";
const SLUG_ERROR_ID = "org-settings-slug-error";
const SLUG_HINT_ID = "org-settings-slug-hint";
const SLUG_HELP_ID = "org-settings-slug-help";

type OrganizationSettingsFormProps = {
  organizationId: string;
  savedName: string;
  savedSlug: string;
};

type ErrorActionState = Extract<
  UpdateOrganizationActionState,
  { status: "error" }
>;

function resolveViewState(
  state: UpdateOrganizationActionState,
  clientErrors: OrganizationFieldErrors,
  clientNotice: string | null,
) {
  const errorState = state.status === "error" ? state : null;
  const sessionExpired = errorState?.code === "unauthenticated";
  const conflict = errorState?.code === "conflict";
  const serverFieldErrors = errorState
    ? errorState.fieldErrors
    : ({} as OrganizationFieldErrors);
  const hasClientErrors = Object.keys(clientErrors).length > 0;
  const fieldErrors = hasClientErrors ? clientErrors : serverFieldErrors;
  const hasFieldErrors = Object.keys(fieldErrors).length > 0;

  const serverValidation = errorState?.code === "validation";
  const showSummary = hasClientErrors || (serverValidation && hasFieldErrors);
  const summaryNotice = clientNotice ?? (errorState ? errorState.notice : "");

  const failureState =
    errorState && !sessionExpired && !conflict && !showSummary
      ? errorState
      : null;

  return {
    sessionExpired,
    showSummary,
    summaryNotice,
    failureState,
    fieldErrors,
  };
}

function summaryLinksFor(fieldErrors: OrganizationFieldErrors) {
  return [
    ...(fieldErrors.name
      ? [{ href: `#${NAME_ID}`, label: "Organisation name" }]
      : []),
    ...(fieldErrors.slug
      ? [{ href: `#${SLUG_ID}`, label: "Organisation address" }]
      : []),
  ];
}

function signInHrefFor(savedSlug: string) {
  return `/login?${new URLSearchParams({
    reason: "session-expired",
    next: `/o/${savedSlug}/settings`,
  }).toString()}`;
}

function SessionExpiredNotice({ savedSlug }: { savedSlug: string }) {
  return (
    <InlineNotice tone="warning" title="Your session expired.">
      Your edits are still here.{" "}
      <Link
        href={signInHrefFor(savedSlug)}
        className="font-medium text-foreground underline underline-offset-2"
      >
        Sign in again
      </Link>{" "}
      to finish saving them.
    </InlineNotice>
  );
}

function SettingsErrorSummary({
  summaryRef,
  notice,
  fieldErrors,
}: {
  summaryRef: React.RefObject<HTMLDivElement | null>;
  notice: string;
  fieldErrors: OrganizationFieldErrors;
}) {
  return (
    <FormErrorSummary
      ref={summaryRef}
      notice={notice}
      links={summaryLinksFor(fieldErrors)}
    />
  );
}

function SettingsFailure({
  state,
  pending,
  savedSlug,
}: {
  state: ErrorActionState;
  pending: boolean;
  savedSlug: string;
}) {
  return (
    <div className="flex flex-col items-start gap-2">
      <InlineNotice
        tone="error"
        title={
          state.code === "stale"
            ? "Settings are out of date"
            : "Settings could not be saved"
        }
      >
        {state.code === "unknown"
          ? "Nothing was changed. Your edits are still here."
          : state.notice}
      </InlineNotice>
      {state.code === "unknown" ? (
        <Button
          type="submit"
          form={FORM_ID}
          variant="outline"
          size="sm"
          disabled={pending}
        >
          Try again
        </Button>
      ) : null}
      {state.code === "stale" ? (
        <Link
          href={`/o/${savedSlug}/settings`}
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          Reload latest
        </Link>
      ) : null}
    </div>
  );
}

function FieldError({ id, message }: { id: string; message: string }) {
  return (
    <p id={id} role="alert" className="text-[13px] leading-5 text-destructive">
      {message}
    </p>
  );
}

function NameField({
  value,
  error,
  readOnly,
  onChange,
}: {
  value: string;
  error: string | undefined;
  readOnly: boolean;
  onChange: (event: React.ChangeEvent<HTMLInputElement>) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-2 max-md:gap-1">
        <Label htmlFor={NAME_ID}>Organisation name</Label>
        <Input
          id={NAME_ID}
          name="name"
          value={value}
          onChange={onChange}
          autoComplete="organization"
          readOnly={readOnly}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? NAME_ERROR_ID : undefined}
          className="text-base [@media(pointer:coarse)]:h-11"
        />
      </div>
      {error ? <FieldError id={NAME_ERROR_ID} message={error} /> : null}
    </div>
  );
}

function SlugField({
  value,
  savedSlug,
  error,
  readOnly,
  onChange,
}: {
  value: string;
  savedSlug: string;
  error: string | undefined;
  readOnly: boolean;
  onChange: (event: React.ChangeEvent<HTMLInputElement>) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-2 max-md:gap-1">
        <Label htmlFor={SLUG_ID}>Organisation address</Label>
        <Input
          id={SLUG_ID}
          name="slug"
          value={value}
          onChange={onChange}
          readOnly={readOnly}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          aria-describedby={`${SLUG_HINT_ID} ${SLUG_HELP_ID}${
            error ? ` ${SLUG_ERROR_ID}` : ""
          }`}
          className="text-base [@media(pointer:coarse)]:h-11"
        />
      </div>
      <div className="flex flex-col gap-1">
        <p
          id={SLUG_HINT_ID}
          className="text-[13px] leading-5 text-muted-foreground"
        >
          app.tcktr.com/{value.trim() || savedSlug}
        </p>
        <p
          id={SLUG_HELP_ID}
          className="text-[13px] leading-5 text-muted-foreground"
        >
          Lowercase letters, numbers and hyphens. Changing it changes the
          address people use.
        </p>
      </div>
      {error ? <FieldError id={SLUG_ERROR_ID} message={error} /> : null}
    </div>
  );
}

function SettingsActions({
  saveRef,
  disabled,
  pending,
  onDiscard,
}: {
  saveRef: React.RefObject<HTMLButtonElement | null>;
  disabled: boolean;
  pending: boolean;
  onDiscard: () => void;
}) {
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        onClick={onDiscard}
        disabled={disabled}
        className="w-full sm:w-auto [@media(pointer:coarse)]:h-11"
      >
        Discard
      </Button>
      <Button
        ref={saveRef}
        type="submit"
        form={FORM_ID}
        disabled={disabled}
        className="w-full sm:w-auto [@media(pointer:coarse)]:h-11"
      >
        {pending ? "Saving…" : "Save changes"}
      </Button>
    </>
  );
}

function AddressChangeDialog({
  open,
  savedSlug,
  slug,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  savedSlug: string;
  slug: string;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Change the organisation address?</AlertDialogTitle>
          <AlertDialogDescription>
            The address changes from app.tcktr.com/{savedSlug} to app.tcktr.com/
            {slug.trim()}. Links to the old address keep working. Nothing is
            deleted.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction type="button" onClick={onConfirm}>
            Change address
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function OrganizationSettingsForm({
  organizationId,
  savedName,
  savedSlug,
}: OrganizationSettingsFormProps) {
  const t = useTranslations();
  const [state, formAction, pending] = useActionState(
    updateOrganizationAction,
    INITIAL_STATE,
  );
  const [name, setName] = useState(savedName);
  const [slug, setSlug] = useState(savedSlug);
  const [clientErrors, setClientErrors] = useState<OrganizationFieldErrors>({});
  const [clientNotice, setClientNotice] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [clientSubmit, setClientSubmit] = useState(0);

  const formRef = useRef<HTMLFormElement>(null);
  const summaryRef = useRef<HTMLDivElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  const confirmedRef = useRef(false);

  // Focus is a DOM side effect, so it belongs in an effect rather than render.
  useEffect(() => {
    if (clientSubmit > 0) {
      summaryRef.current?.focus();
    }
  }, [clientSubmit]);

  useEffect(() => {
    if (state.status === "error" && state.code === "validation") {
      summaryRef.current?.focus();
    }
  }, [state]);

  const {
    sessionExpired,
    showSummary,
    summaryNotice,
    failureState,
    fieldErrors,
  } = resolveViewState(state, clientErrors, clientNotice);

  const dirty = name !== savedName || slug !== savedSlug;
  const actionsDisabled = !dirty || pending || sessionExpired;

  function clearClientErrors() {
    setClientErrors({});
    setClientNotice(null);
  }

  function handleNameChange(event: React.ChangeEvent<HTMLInputElement>) {
    setName(event.target.value);
    clearClientErrors();
  }

  function handleSlugChange(event: React.ChangeEvent<HTMLInputElement>) {
    setSlug(event.target.value);
    confirmedRef.current = false;
    clearClientErrors();
  }

  function handleDiscard() {
    setName(savedName);
    setSlug(savedSlug);
    confirmedRef.current = false;
    clearClientErrors();
    setDialogOpen(false);
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    // Each attempt starts clean; the submitted values decide what reappears.
    setClientErrors({});
    setClientNotice(null);

    const parsed = updateOrganizationInputSchema.safeParse({
      name,
      slug,
      expectedSlug: savedSlug,
    });
    if (!parsed.success) {
      event.preventDefault();
      const codes = fieldErrorsFromIssues(parsed.error.issues);
      setClientErrors(resolveFieldErrors(t, codes));
      setClientNotice(
        t("Organizations.Validation.fieldsBeforeSave", {
          count: Object.keys(codes).length,
        }),
      );
      setClientSubmit((counted) => counted + 1);
      return;
    }

    if (slug.trim() !== savedSlug && !confirmedRef.current) {
      event.preventDefault();
      setDialogOpen(true);
      return;
    }

    confirmedRef.current = false;
  }

  function handleDialogOpenChange(open: boolean) {
    setDialogOpen(open);
    if (!open) {
      saveRef.current?.focus();
    }
  }

  function handleConfirmAddress() {
    confirmedRef.current = true;
    setDialogOpen(false);
    formRef.current?.requestSubmit();
  }

  return (
    <>
      {sessionExpired ? <SessionExpiredNotice savedSlug={savedSlug} /> : null}

      {showSummary ? (
        <SettingsErrorSummary
          summaryRef={summaryRef}
          notice={summaryNotice}
          fieldErrors={fieldErrors}
        />
      ) : null}

      {failureState ? (
        <SettingsFailure
          state={failureState}
          pending={pending}
          savedSlug={savedSlug}
        />
      ) : null}

      <SettingsSection
        title="Organisation identity"
        description={`The name people see, and the address they use to reach ${savedName}.`}
        footer={
          <SettingsActions
            saveRef={saveRef}
            disabled={actionsDisabled}
            pending={pending}
            onDiscard={handleDiscard}
          />
        }
      >
        <form
          ref={formRef}
          id={FORM_ID}
          action={formAction}
          onSubmit={handleSubmit}
          noValidate
          className="flex flex-col gap-4"
        >
          <input type="hidden" name="organizationId" value={organizationId} />
          <input type="hidden" name="expectedSlug" value={savedSlug} />

          <NameField
            value={name}
            error={fieldErrors.name}
            readOnly={sessionExpired}
            onChange={handleNameChange}
          />

          <SlugField
            value={slug}
            savedSlug={savedSlug}
            error={fieldErrors.slug}
            readOnly={sessionExpired}
            onChange={handleSlugChange}
          />
        </form>
      </SettingsSection>

      <AddressChangeDialog
        open={dialogOpen}
        savedSlug={savedSlug}
        slug={slug}
        onOpenChange={handleDialogOpenChange}
        onConfirm={handleConfirmAddress}
      />
    </>
  );
}
