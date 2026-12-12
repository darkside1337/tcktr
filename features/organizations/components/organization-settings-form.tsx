"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { InlineNotice } from "../../../components/shared/inline-notice";
import { SettingsSection } from "../../../components/shared/settings-section";
import { Button } from "../../../components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "../../../components/ui/alert-dialog";
import { Input } from "../../../components/ui/input";
import { Label } from "../../../components/ui/label";
import {
  updateOrganizationAction,
  type UpdateOrganizationActionState,
} from "../actions";
import { updateOrganizationInputSchema } from "../schemas";

const INITIAL_STATE: UpdateOrganizationActionState = { status: "idle" };

const FORM_ID = "organisation-settings-form";
const NAME_ID = "org-settings-name";
const SLUG_ID = "org-settings-slug";
const NAME_ERROR_ID = "org-settings-name-error";
const SLUG_ERROR_ID = "org-settings-slug-error";
const SLUG_HINT_ID = "org-settings-slug-hint";
const SLUG_HELP_ID = "org-settings-slug-help";

type FieldErrors = { name?: string; slug?: string };

type OrganizationSettingsFormProps = {
  organizationId: string;
  savedName: string;
  savedSlug: string;
  // The server renders the saved notice from ?saved=1; the form refreshes the
  // shell once so ADR-0015's long-lived header picks up the new name.
  showSaved: boolean;
};

function fieldErrorsFrom(issues: { path: PropertyKey[]; message: string }[]) {
  const errors: FieldErrors = {};

  for (const issue of issues) {
    const field = issue.path[0];
    if (field === "name" && !errors.name) {
      errors.name = issue.message;
    }
    if (field === "slug" && !errors.slug) {
      errors.slug = issue.message;
    }
  }

  return errors;
}

export function OrganizationSettingsForm({
  organizationId,
  savedName,
  savedSlug,
  showSaved,
}: OrganizationSettingsFormProps) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState(
    updateOrganizationAction,
    INITIAL_STATE,
  );
  const [name, setName] = useState(savedName);
  const [slug, setSlug] = useState(savedSlug);
  const [clientErrors, setClientErrors] = useState<FieldErrors>({});
  const [clientNotice, setClientNotice] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [clientSubmit, setClientSubmit] = useState(0);

  const formRef = useRef<HTMLFormElement>(null);
  const summaryRef = useRef<HTMLDivElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  const confirmedRef = useRef(false);
  const refreshedRef = useRef(false);

  // One-shot refresh after the redirect: revalidatePath covers the layout, but
  // a long-lived shell is not guaranteed to re-render on its own (ADR-0015).
  useEffect(() => {
    if (showSaved && !refreshedRef.current) {
      refreshedRef.current = true;
      router.refresh();
    }
  }, [showSaved, router]);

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

  const sessionExpired =
    state.status === "error" && state.code === "unauthenticated";
  const conflict = state.status === "error" && state.code === "conflict";
  const serverFieldErrors =
    state.status === "error" ? state.fieldErrors : ({} as FieldErrors);
  const hasClientErrors = Object.keys(clientErrors).length > 0;
  const fieldErrors = hasClientErrors ? clientErrors : serverFieldErrors;
  const hasFieldErrors = Object.keys(fieldErrors).length > 0;

  const serverValidation =
    state.status === "error" && state.code === "validation";
  const showSummary = hasClientErrors || (serverValidation && hasFieldErrors);
  const summaryNotice =
    clientNotice ?? (state.status === "error" ? state.notice : "");

  const failure =
    state.status === "error" && !sessionExpired && !conflict && !showSummary;

  const dirty = name !== savedName || slug !== savedSlug;
  const actionsDisabled = !dirty || pending || sessionExpired;

  const signInHref = `/login?${new URLSearchParams({
    reason: "session-expired",
    next: `/o/${savedSlug}/settings`,
  }).toString()}`;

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

    const parsed = updateOrganizationInputSchema.safeParse({ name, slug });
    if (!parsed.success) {
      event.preventDefault();
      const errors = fieldErrorsFrom(parsed.error.issues);
      setClientErrors(errors);
      const count = Object.keys(errors).length;
      setClientNotice(
        count === 1
          ? "Check 1 field before you save."
          : `Check ${count} fields before you save.`,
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
      {sessionExpired ? (
        <InlineNotice tone="warning" title="Your session expired.">
          Your edits are still here.{" "}
          <Link
            href={signInHref}
            className="font-medium text-foreground underline underline-offset-2"
          >
            Sign in again
          </Link>{" "}
          to finish saving them.
        </InlineNotice>
      ) : null}

      {showSummary ? (
        <div
          ref={summaryRef}
          tabIndex={-1}
          role="alert"
          data-error-summary
          className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-[13px] leading-5 text-foreground outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <p className="font-medium">{summaryNotice}</p>
          {hasFieldErrors ? (
            <ul className="mt-1 flex flex-col gap-1">
              {fieldErrors.name ? (
                <li>
                  <a
                    href={`#${NAME_ID}`}
                    className="underline underline-offset-2"
                  >
                    Organisation name
                  </a>
                </li>
              ) : null}
              {fieldErrors.slug ? (
                <li>
                  <a
                    href={`#${SLUG_ID}`}
                    className="underline underline-offset-2"
                  >
                    Organisation address
                  </a>
                </li>
              ) : null}
            </ul>
          ) : null}
        </div>
      ) : null}

      {failure ? (
        <div className="flex flex-col items-start gap-2">
          <InlineNotice tone="error" title="Settings could not be saved">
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
        </div>
      ) : null}

      <SettingsSection
        title="Organisation identity"
        description={`The name people see, and the address they use to reach ${savedName}.`}
        footer={
          <>
            <Button
              type="button"
              variant="ghost"
              onClick={handleDiscard}
              disabled={actionsDisabled}
              className="w-full sm:w-auto [@media(pointer:coarse)]:h-11"
            >
              Discard
            </Button>
            <Button
              ref={saveRef}
              type="submit"
              form={FORM_ID}
              disabled={actionsDisabled}
              className="w-full sm:w-auto [@media(pointer:coarse)]:h-11"
            >
              {pending ? "Saving…" : "Save changes"}
            </Button>
          </>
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

          <div className="flex flex-col gap-2">
            <Label htmlFor={NAME_ID}>Organisation name</Label>
            <Input
              id={NAME_ID}
              name="name"
              value={name}
              onChange={handleNameChange}
              autoComplete="organization"
              readOnly={sessionExpired}
              aria-invalid={fieldErrors.name ? true : undefined}
              aria-describedby={fieldErrors.name ? NAME_ERROR_ID : undefined}
              className="[@media(pointer:coarse)]:h-11"
            />
            {fieldErrors.name ? (
              <p
                id={NAME_ERROR_ID}
                role="alert"
                className="text-[13px] leading-5 text-destructive"
              >
                {fieldErrors.name}
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor={SLUG_ID}>Organisation address</Label>
            <Input
              id={SLUG_ID}
              name="slug"
              value={slug}
              onChange={handleSlugChange}
              readOnly={sessionExpired}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              aria-invalid={fieldErrors.slug ? true : undefined}
              aria-describedby={`${SLUG_HINT_ID} ${SLUG_HELP_ID}${
                fieldErrors.slug ? ` ${SLUG_ERROR_ID}` : ""
              }`}
              className="[@media(pointer:coarse)]:h-11"
            />
            <p
              id={SLUG_HINT_ID}
              className="text-[13px] leading-5 text-muted-foreground"
            >
              app.tcktr.com/{slug.trim() || savedSlug}
            </p>
            <p
              id={SLUG_HELP_ID}
              className="text-[13px] leading-5 text-muted-foreground"
            >
              Lowercase letters, numbers and hyphens. Changing it changes the
              address people use.
            </p>
            {fieldErrors.slug ? (
              <p
                id={SLUG_ERROR_ID}
                role="alert"
                className="text-[13px] leading-5 text-destructive"
              >
                {fieldErrors.slug}
              </p>
            ) : null}
          </div>
        </form>
      </SettingsSection>

      <AlertDialog open={dialogOpen} onOpenChange={handleDialogOpenChange}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Change the organisation address?
            </AlertDialogTitle>
            <AlertDialogDescription>
              The address changes from app.tcktr.com/{savedSlug} to
              app.tcktr.com/{slug.trim()}. Links to the old address keep
              working. Nothing is deleted.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction type="button" onClick={handleConfirmAddress}>
              Change address
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
