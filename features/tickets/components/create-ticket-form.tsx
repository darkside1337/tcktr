"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useWorkspaceMode } from "@/components/shared/workspace-mode";
import { workspacePath } from "@/lib/routing/workspace-mode";
import { InlineNotice } from "@/components/shared/inline-notice";
import { FormErrorSummary } from "@/components/shared/form-error-summary";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  AttachmentField,
  HeldHelper,
} from "@/features/attachments/components/attachment-field";
import { AttachmentHiddenInputs } from "@/features/attachments/components/attachment-hidden-inputs";
import { AttachmentSessionNotice } from "@/features/attachments/components/attachment-session-notice";
import { useAttachmentUploads } from "@/features/attachments/components/use-attachment-uploads";
import { currentSessionExpiredLoginHref } from "@/lib/auth/session-expired-login-browser";
import {
  clearCreateTicketDraft,
  readCreateTicketDraft,
  writeCreateTicketDraft,
} from "@/lib/drafts/session-drafts";
import {
  createTicketAction,
  demoCreateTicketAction,
  type CreateTicketActionState,
} from "@/features/tickets/actions";
import {
  TICKET_DESCRIPTION_MAX,
  TICKET_SUBJECT_MAX,
  type TicketFieldErrors,
} from "@/features/tickets/schemas";

const INITIAL_STATE: CreateTicketActionState = { status: "idle" };

const FORM_ID = "create-ticket-form";
const SUBJECT_ID = "ticket-subject";
const DESCRIPTION_ID = "ticket-description";
const SUBJECT_ERROR_ID = "ticket-subject-error";
const DESCRIPTION_ERROR_ID = "ticket-description-error";
const SUMMARY_ID = "ticket-error-summary";
const SUBMIT_HELD_HELPER_ID = "ticket-submit-held-helper";

type CreateTicketFormProps = {
  organizationSlug: string;
  idempotencyKey: string;
  viewerId: string;
  attachmentsOff?: boolean;
  attachmentsOffLabel?: string;
};

type SummaryEntry = { fieldId: string; label: string };

function focusField(id: string) {
  const field = document.getElementById(id);
  if (field instanceof HTMLElement) {
    // While uploading the P-12 dropzone label is unmounted, so the sr-only
    // attachments input would take focus invisibly; focus the visible
    // uploading summary instead. With a dropzone mounted the input keeps
    // its peer-focus ring and behaviour is unchanged.
    const attachmentField = field.closest("[data-attachment-field]");
    if (!attachmentField?.querySelector("[data-attachment-dropzone]")) {
      const summary = attachmentField?.querySelector<HTMLElement>(
        "[data-attachment-summary]",
      );
      if (summary) {
        summary.focus();
        return;
      }
    }
    field.focus();
  }
}

function resolveIdempotencyKey(
  state: CreateTicketActionState,
  idempotencyKey: string,
): string {
  return state.status === "error" && state.values.idempotencyKey
    ? state.values.idempotencyKey
    : idempotencyKey;
}

function buildSummaryEntries(
  fieldErrors: TicketFieldErrors,
  hasRejectedAttachments: boolean,
  labels: { subject: string; description: string; attachments: string },
): SummaryEntry[] {
  const entries: SummaryEntry[] = [];
  if (fieldErrors.subject) {
    entries.push({ fieldId: SUBJECT_ID, label: labels.subject });
  }
  if (fieldErrors.description) {
    entries.push({ fieldId: DESCRIPTION_ID, label: labels.description });
  }
  if (hasRejectedAttachments) {
    entries.push({
      fieldId: "ticket-attachments-input",
      label: labels.attachments,
    });
  }
  return entries;
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) {
    return null;
  }
  return (
    <p id={id} role="alert" className="text-[13px] leading-5 text-destructive">
      {message}
    </p>
  );
}

function SubjectField({
  value,
  onChange,
  error,
}: {
  value: string;
  onChange: (value: string) => void;
  error?: string;
}) {
  const t = useTranslations("Tickets.create");
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={SUBJECT_ID}>{t("subjectLabel")}</Label>
      <Input
        id={SUBJECT_ID}
        name="subject"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={t("subjectPlaceholder")}
        maxLength={TICKET_SUBJECT_MAX}
        autoComplete="off"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? SUBJECT_ERROR_ID : undefined}
        className="text-base [@media(pointer:coarse)]:h-11"
      />
      <FieldError id={SUBJECT_ERROR_ID} message={error} />
    </div>
  );
}

function DescriptionField({
  value,
  onChange,
  error,
}: {
  value: string;
  onChange: (value: string) => void;
  error?: string;
}) {
  const t = useTranslations("Tickets.create");
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={DESCRIPTION_ID}>{t("descriptionLabel")}</Label>
      <Textarea
        id={DESCRIPTION_ID}
        name="description"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={t("descriptionPlaceholder")}
        rows={10}
        maxLength={TICKET_DESCRIPTION_MAX}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? DESCRIPTION_ERROR_ID : undefined}
        className="min-h-40 text-base"
      />
      <FieldError id={DESCRIPTION_ERROR_ID} message={error} />
    </div>
  );
}

function TicketErrorRegion({
  state,
  fieldErrors,
  hasRejectedAttachments,
}: {
  state: CreateTicketActionState;
  fieldErrors: TicketFieldErrors;
  hasRejectedAttachments: boolean;
}) {
  const t = useTranslations("Tickets.create");
  const summaryRef = useRef<HTMLDivElement>(null);
  const summaryEntries = buildSummaryEntries(
    fieldErrors,
    hasRejectedAttachments,
    {
      subject: t("fields.subject"),
      description: t("fields.description"),
      attachments: t("fields.attachments"),
    },
  );
  const showSummary = summaryEntries.length > 0 && state.status === "error";

  useEffect(() => {
    if (showSummary) {
      summaryRef.current?.focus();
    }
  }, [showSummary, state]);

  return (
    <>
      {showSummary ? (
        <FormErrorSummary
          id={SUMMARY_ID}
          ref={summaryRef}
          notice={t("summary", { count: summaryEntries.length })}
          links={summaryEntries.map(({ fieldId, label }) => ({
            href: `#${fieldId}`,
            label,
            onClick: (event) => {
              event.preventDefault();
              focusField(fieldId);
            },
          }))}
        />
      ) : null}

      {state.status === "error" &&
      !showSummary &&
      state.code !== "unauthenticated" ? (
        <InlineNotice tone="error" title={state.notice} />
      ) : null}
    </>
  );
}

function SessionExpiredNotice({ sessionExpired }: { sessionExpired: boolean }) {
  if (!sessionExpired) {
    return null;
  }
  return (
    <AttachmentSessionNotice signInHref={currentSessionExpiredLoginHref()} />
  );
}

function CreateTicketFormFooter({
  organizationSlug,
  pending,
  uploading,
}: {
  organizationSlug: string;
  pending: boolean;
  uploading: boolean;
}) {
  const t = useTranslations("Tickets.create");
  const mode = useWorkspaceMode();
  return (
    // Frame parity: on phones the foot is a pinned bar (sticky, the bleed
    // and negative bottom margin cancel the page padding so it meets the
    // edge); from md up it sits in flow after the fields. The held helper
    // sits between Cancel and Submit while uploads finish.
    <div className="sticky bottom-0 z-10 -mx-4 -mb-4 mt-auto flex flex-col gap-2 border-t border-border bg-background px-4 pt-4 md:static md:mx-0 md:mb-0 md:mt-0 md:flex-row md:items-center md:justify-end md:border-t-0 md:bg-transparent md:px-0 md:pt-0">
      <div className="flex flex-row items-center gap-2 md:contents">
        <Link
          href={workspacePath(mode, organizationSlug, "/tickets")}
          className={buttonVariants({
            variant: "outline",
            className: "flex-1 [@media(pointer:coarse)]:h-11 md:flex-none",
          })}
        >
          {t("cancel")}
        </Link>
        {uploading ? (
          <div className="min-w-0 flex-1 text-center md:flex-none">
            <HeldHelper id={SUBMIT_HELD_HELPER_ID} />
          </div>
        ) : null}
        <Button
          type="submit"
          variant={uploading ? "held" : "default"}
          disabled={pending || uploading}
          aria-describedby={uploading ? SUBMIT_HELD_HELPER_ID : undefined}
          className="flex-1 [@media(pointer:coarse)]:h-11 md:flex-none"
        >
          {pending ? t("submitting") : t("submit")}
        </Button>
      </div>
      {pending ? (
        <p className="text-[13px] leading-5 text-muted-foreground md:ms-2">
          {t("pendingNote")}
        </p>
      ) : null}
    </div>
  );
}

// The P-12 form is a client leaf. The server action owns validation and the
// redirect; this leaf keeps the typed values, the uploaded attachments, the
// server key and the focus behaviour the code-time list requires.
export function CreateTicketForm({
  organizationSlug,
  idempotencyKey,
  viewerId,
  attachmentsOff = false,
  attachmentsOffLabel,
}: CreateTicketFormProps) {
  const mode = useWorkspaceMode();
  const [state, formAction, pending] = useActionState(
    mode === "demo" ? demoCreateTicketAction : createTicketAction,
    INITIAL_STATE,
  );
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [idempotencyKeyState, setIdempotencyKeyState] =
    useState(idempotencyKey);
  const [attachmentAnnouncement, setAttachmentAnnouncement] = useState("");
  const expiredSavedState = useRef<CreateTicketActionState | null>(null);
  const uploads = useAttachmentUploads({
    orgSlug: organizationSlug,
    onAnnounce: setAttachmentAnnouncement,
  });

  // Restore the draft kept across the sign-in round trip after mount; the
  // server render never touches storage, and current typed state wins. The
  // stored copy is consumed so a later visit starts clean.
  useEffect(() => {
    const scope = { viewerId, orgSlug: organizationSlug };
    const saved = readCreateTicketDraft(scope);
    if (!saved) {
      return;
    }
    let cancelled = false;
    // Storage is only readable after mount; defer the hydration-safe restore
    // to a microtask rather than setting state synchronously in the effect.
    queueMicrotask(() => {
      if (cancelled) {
        return;
      }
      clearCreateTicketDraft(scope);
      setSubject((current) => current || saved.subject);
      setDescription((current) => current || saved.description);
      setIdempotencyKeyState((current) =>
        current === idempotencyKey ? saved.idempotencyKey : current,
      );
    });
    return () => {
      cancelled = true;
    };
  }, [viewerId, organizationSlug, idempotencyKey]);

  // A submit that lost its session returns the submitted values and key;
  // persist exactly those so sign-in can return to this form with them.
  useEffect(() => {
    if (state.status !== "error" || state.code !== "unauthenticated") {
      return;
    }
    if (expiredSavedState.current === state) {
      return;
    }
    expiredSavedState.current = state;
    writeCreateTicketDraft(
      { viewerId, orgSlug: organizationSlug },
      {
        subject: state.values.subject,
        description: state.values.description,
        idempotencyKey: state.values.idempotencyKey || idempotencyKeyState,
      },
    );
  }, [state, viewerId, organizationSlug, idempotencyKeyState]);

  const fieldErrors = state.status === "error" ? state.fieldErrors : {};
  // Rejected attachment rows never block submit and stay out of the hidden
  // ids, but on a failed submit they count as the Attachments field in the
  // error summary (frame P-12 error state).
  const hasRejectedAttachments =
    !attachmentsOff && uploads.files.some((file) => file.status === "rejected");
  const submitExpired =
    state.status === "error" && state.code === "unauthenticated";
  const key = resolveIdempotencyKey(state, idempotencyKeyState);

  return (
    <form
      id={FORM_ID}
      action={formAction}
      noValidate
      aria-busy={pending || undefined}
      className="flex flex-1 flex-col gap-6"
    >
      <input type="hidden" name="orgSlug" value={organizationSlug} />
      <input type="hidden" name="idempotencyKey" value={key} />
      {attachmentsOff ? null : (
        <AttachmentHiddenInputs ids={uploads.hiddenIds} />
      )}
      <p role="status" aria-live="polite" className="sr-only">
        {attachmentAnnouncement}
      </p>

      <SessionExpiredNotice
        sessionExpired={uploads.sessionExpired || submitExpired}
      />

      <TicketErrorRegion
        state={state}
        fieldErrors={fieldErrors}
        hasRejectedAttachments={hasRejectedAttachments}
      />

      <SubjectField
        value={subject}
        onChange={setSubject}
        error={fieldErrors.subject}
      />

      <DescriptionField
        value={description}
        onChange={setDescription}
        error={fieldErrors.description}
      />

      {attachmentsOff ? (
        attachmentsOffLabel ? (
          <p
            data-attachments-off
            className="text-[13px] leading-5 text-muted-foreground"
          >
            {attachmentsOffLabel}
          </p>
        ) : null
      ) : (
        <AttachmentField
          idPrefix="ticket-attachments"
          variant="dropzone"
          showLimits
          files={uploads.files}
          draftNotice={uploads.draftNotice}
          disabled={pending}
          onAddFiles={uploads.addFiles}
          onRemove={(keyToRemove) => uploads.remove(keyToRemove)}
          onRetry={(keyToRetry) => {
            void uploads.retry(keyToRetry);
          }}
        />
      )}

      <CreateTicketFormFooter
        organizationSlug={organizationSlug}
        pending={pending}
        uploading={!attachmentsOff && uploads.uploading}
      />
    </form>
  );
}
