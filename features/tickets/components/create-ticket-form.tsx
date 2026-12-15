"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import { InlineNotice } from "../../../components/shared/inline-notice";
import { FormErrorSummary } from "../../../components/shared/form-error-summary";
import { Button, buttonVariants } from "../../../components/ui/button";
import { Input } from "../../../components/ui/input";
import { Label } from "../../../components/ui/label";
import { Textarea } from "../../../components/ui/textarea";
import {
  AttachmentField,
  HeldHelper,
} from "../../attachments/components/attachment-field";
import { AttachmentHiddenInputs } from "../../attachments/components/attachment-hidden-inputs";
import { AttachmentSessionNotice } from "../../attachments/components/attachment-session-notice";
import { useAttachmentUploads } from "../../attachments/components/use-attachment-uploads";
import { createTicketAction, type CreateTicketActionState } from "../actions";
import { TICKET_DESCRIPTION_MAX, TICKET_SUBJECT_MAX } from "../schemas";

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
};

function focusField(id: string) {
  const field = document.getElementById(id);
  if (field instanceof HTMLElement) {
    field.focus();
  }
}

function signInHrefForCurrentUrl(): string {
  const next = `${window.location.pathname}${window.location.search}`;
  return `/login?${new URLSearchParams({
    reason: "session-expired",
    next,
  }).toString()}`;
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

// The P-12 form is a client leaf. The server action owns validation and the
// redirect; this leaf keeps the typed values, the uploaded attachments, the
// server key and the focus behaviour the code-time list requires.
export function CreateTicketForm({
  organizationSlug,
  idempotencyKey,
}: CreateTicketFormProps) {
  const [state, formAction, pending] = useActionState(
    createTicketAction,
    INITIAL_STATE,
  );
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [attachmentAnnouncement, setAttachmentAnnouncement] = useState("");
  const summaryRef = useRef<HTMLDivElement>(null);
  const uploads = useAttachmentUploads({
    orgSlug: organizationSlug,
    onAnnounce: setAttachmentAnnouncement,
  });

  const fieldErrors = state.status === "error" ? state.fieldErrors : {};
  const fieldErrorEntries: { fieldId: string; message: string }[] = [];
  if (fieldErrors.subject) {
    fieldErrorEntries.push({
      fieldId: SUBJECT_ID,
      message: fieldErrors.subject,
    });
  }
  if (fieldErrors.description) {
    fieldErrorEntries.push({
      fieldId: DESCRIPTION_ID,
      message: fieldErrors.description,
    });
  }
  const hasFieldErrors = fieldErrorEntries.length > 0;
  const key =
    state.status === "error" && state.values.idempotencyKey
      ? state.values.idempotencyKey
      : idempotencyKey;

  useEffect(() => {
    if (hasFieldErrors) {
      summaryRef.current?.focus();
    }
  }, [hasFieldErrors, state]);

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
      <AttachmentHiddenInputs ids={uploads.hiddenIds} />
      <p role="status" aria-live="polite" className="sr-only">
        {attachmentAnnouncement}
      </p>

      {uploads.sessionExpired ? (
        <AttachmentSessionNotice signInHref={signInHrefForCurrentUrl()} />
      ) : null}

      {hasFieldErrors ? (
        <FormErrorSummary
          id={SUMMARY_ID}
          ref={summaryRef}
          notice="Check your request and try again."
          links={fieldErrorEntries.map(({ fieldId, message }) => ({
            href: `#${fieldId}`,
            label: message,
            onClick: (event) => {
              event.preventDefault();
              focusField(fieldId);
            },
          }))}
        />
      ) : null}

      {state.status === "error" && !hasFieldErrors ? (
        <InlineNotice tone="error" title={state.notice} />
      ) : null}

      <div className="flex flex-col gap-2">
        <Label htmlFor={SUBJECT_ID}>Subject</Label>
        <Input
          id={SUBJECT_ID}
          name="subject"
          value={subject}
          onChange={(event) => setSubject(event.target.value)}
          maxLength={TICKET_SUBJECT_MAX}
          autoComplete="off"
          aria-invalid={fieldErrors.subject ? true : undefined}
          aria-describedby={fieldErrors.subject ? SUBJECT_ERROR_ID : undefined}
          className="text-base [@media(pointer:coarse)]:h-11"
        />
        <FieldError id={SUBJECT_ERROR_ID} message={fieldErrors.subject} />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor={DESCRIPTION_ID}>Description</Label>
        <Textarea
          id={DESCRIPTION_ID}
          name="description"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          rows={10}
          maxLength={TICKET_DESCRIPTION_MAX}
          aria-invalid={fieldErrors.description ? true : undefined}
          aria-describedby={
            fieldErrors.description ? DESCRIPTION_ERROR_ID : undefined
          }
          className="min-h-40 text-base"
        />
        <FieldError
          id={DESCRIPTION_ERROR_ID}
          message={fieldErrors.description}
        />
      </div>

      <AttachmentField
        idPrefix="ticket-attachments"
        showLimits={false}
        files={uploads.files}
        disabled={pending}
        onAddFiles={uploads.addFiles}
        onRemove={(keyToRemove) => {
          void uploads.remove(keyToRemove);
        }}
        onRetry={(keyToRetry) => {
          void uploads.retry(keyToRetry);
        }}
      />

      {/* The foot is pinned to the panel at every width: sticky for scrolling
          bodies, mt-auto for short ones, the bleed and the negative bottom
          margin cancel the page padding so it meets the edge. */}
      <div className="sticky bottom-0 z-10 -mx-4 -mb-4 mt-auto flex flex-col gap-2 border-t border-border bg-background px-4 pt-6 md:mx-0 md:mb-0 md:flex-row md:items-center md:justify-end">
        <div className="flex flex-row items-center gap-2">
          <Link
            href={`/o/${organizationSlug}/tickets`}
            className={buttonVariants({
              variant: "outline",
              className: "flex-1 [@media(pointer:coarse)]:h-11 md:flex-none",
            })}
          >
            Cancel
          </Link>
          <Button
            type="submit"
            disabled={pending || uploads.uploading}
            aria-describedby={
              uploads.uploading ? SUBMIT_HELD_HELPER_ID : undefined
            }
            className="flex-1 [@media(pointer:coarse)]:h-11 md:flex-none"
          >
            {pending ? "Submitting request" : "Submit request"}
          </Button>
        </div>
        {uploads.uploading ? <HeldHelper id={SUBMIT_HELD_HELPER_ID} /> : null}
        {pending ? (
          <p className="text-[13px] leading-5 text-muted-foreground md:ml-2">
            This takes a moment. Keep this page open.
          </p>
        ) : null}
      </div>
    </form>
  );
}
