"use client";

import {
  useActionState,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useWorkspaceMode } from "@/components/shared/workspace-mode";
import { workspacePath } from "@/lib/routing/workspace-mode";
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
import {
  clearOrganizationSettingsDraft,
  readOrganizationSettingsDraft,
  writeOrganizationSettingsDraft,
} from "@/lib/drafts/session-drafts";
import { sessionExpiredLoginHref } from "@/lib/auth/session-expired-login";
import { bidiIsolatorsFor, LtrIsolate } from "@/lib/i18n/bidi";
import { useAppLocale } from "@/lib/i18n/use-app-locale";

const INITIAL_STATE: UpdateOrganizationActionState = { status: "idle" };

const ADDRESS_ORIGIN = "app.tcktr.com/";

const FORM_ID = "organisation-settings-form";
const NAME_ID = "org-settings-name";
const SLUG_ID = "org-settings-slug";
const NAME_ERROR_ID = "org-settings-name-error";
const SLUG_ERROR_ID = "org-settings-slug-error";
const SLUG_HINT_ID = "org-settings-slug-hint";
const SLUG_HELP_ID = "org-settings-slug-help";

type OrganizationSettingsFormProps = {
  viewerId: string;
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

function SessionExpiredNotice({ savedSlug }: { savedSlug: string }) {
  const t = useTranslations("Organizations.settings.form");
  const mode = useWorkspaceMode();

  return (
    <InlineNotice tone="warning" title={t("sessionExpiredTitle")}>
      {t.rich("sessionExpiredBody", {
        signIn: (chunks) => (
          <Link
            href={
              mode === "demo"
                ? "/demo?demo=expired"
                : sessionExpiredLoginHref(
                    workspacePath(mode, savedSlug, "/settings"),
                    "search-params",
                  )
            }
            className="font-medium text-foreground underline underline-offset-2"
          >
            {chunks}
          </Link>
        ),
      })}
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
  const t = useTranslations("Organizations.settings.form");
  const links = [
    ...(fieldErrors.name
      ? [{ href: `#${NAME_ID}`, label: t("nameLabel") }]
      : []),
    ...(fieldErrors.slug
      ? [{ href: `#${SLUG_ID}`, label: t("slugLabel") }]
      : []),
  ];

  return <FormErrorSummary ref={summaryRef} notice={notice} links={links} />;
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
  const t = useTranslations("Organizations.settings.form");
  const mode = useWorkspaceMode();

  return (
    <div className="flex flex-col items-start gap-2">
      <InlineNotice
        tone="error"
        title={state.code === "stale" ? t("staleTitle") : t("failureTitle")}
      >
        {state.code === "unknown" ? t("failureBody") : state.notice}
      </InlineNotice>
      {state.code === "unknown" ? (
        <Button
          type="submit"
          form={FORM_ID}
          variant="outline"
          size="sm"
          disabled={pending}
        >
          {t("tryAgain")}
        </Button>
      ) : null}
      {state.code === "stale" ? (
        <Link
          href={workspacePath(mode, savedSlug, "/settings")}
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          {t("reloadLatest")}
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
  const t = useTranslations("Organizations.settings.form");

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-2 max-md:gap-1">
        <Label htmlFor={NAME_ID}>{t("nameLabel")}</Label>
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
  const t = useTranslations("Organizations.settings.form");

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-2 max-md:gap-1">
        <Label htmlFor={SLUG_ID}>{t("slugLabel")}</Label>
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
          <LtrIsolate>{`${ADDRESS_ORIGIN}${value.trim() || savedSlug}`}</LtrIsolate>
        </p>
        <p
          id={SLUG_HELP_ID}
          className="text-[13px] leading-5 text-muted-foreground"
        >
          {t("slugHelp")}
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
  const t = useTranslations("Organizations.settings.form");

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        onClick={onDiscard}
        disabled={disabled}
        className="w-full sm:w-auto [@media(pointer:coarse)]:h-11"
      >
        {t("discard")}
      </Button>
      <Button
        ref={saveRef}
        type="submit"
        form={FORM_ID}
        disabled={disabled}
        className="w-full sm:w-auto [@media(pointer:coarse)]:h-11"
      >
        {pending ? t("saving") : t("save")}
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
  const t = useTranslations("Organizations.settings.form");
  const address = (chunks: ReactNode) => (
    <LtrIsolate>
      {ADDRESS_ORIGIN}
      {chunks}
    </LtrIsolate>
  );

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("addressDialogTitle")}</AlertDialogTitle>
          <AlertDialogDescription>
            {t.rich("addressDialogBody", {
              savedSlug,
              slug: slug.trim(),
              from: address,
              to: address,
            })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
          <AlertDialogAction type="button" onClick={onConfirm}>
            {t("changeAddress")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function OrganizationSettingsForm({
  viewerId,
  organizationId,
  savedName,
  savedSlug,
}: OrganizationSettingsFormProps) {
  const t = useTranslations();
  const { auto } = bidiIsolatorsFor(useAppLocale() === "ar");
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
  const expiredSavedState = useRef<UpdateOrganizationActionState | null>(null);

  useEffect(() => {
    const scope = { viewerId, organizationId };
    const saved = readOrganizationSettingsDraft(scope);
    if (!saved) {
      return;
    }
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) {
        return;
      }
      clearOrganizationSettingsDraft(scope);
      setName((current) => (current === savedName ? saved.name : current));
      setSlug((current) => (current === savedSlug ? saved.slug : current));
    });
    return () => {
      cancelled = true;
    };
  }, [viewerId, organizationId, savedName, savedSlug]);

  useEffect(() => {
    if (state.status !== "error" || state.code !== "unauthenticated") {
      return;
    }
    if (expiredSavedState.current === state) {
      return;
    }
    expiredSavedState.current = state;
    writeOrganizationSettingsDraft(
      { viewerId, organizationId },
      { name: state.values.name, slug: state.values.slug },
    );
  }, [state, viewerId, organizationId]);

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
    clearOrganizationSettingsDraft({ viewerId, organizationId });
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
      expectedName: savedName,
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
        title={t("Organizations.settings.form.sectionTitle")}
        description={t("Organizations.settings.form.sectionDescription", {
          organizationName: auto(savedName),
        })}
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
          <input type="hidden" name="expectedName" value={savedName} />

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
