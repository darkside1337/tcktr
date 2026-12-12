"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import { InlineNotice } from "../../../components/shared/inline-notice";
import { Button, buttonVariants } from "../../../components/ui/button";
import { Input } from "../../../components/ui/input";
import { Label } from "../../../components/ui/label";
import { Textarea } from "../../../components/ui/textarea";
import { createTicketAction, type CreateTicketActionState } from "../actions";
import { TICKET_DESCRIPTION_MAX, TICKET_SUBJECT_MAX } from "../schemas";

const INITIAL_STATE: CreateTicketActionState = { status: "idle" };

const FORM_ID = "create-ticket-form";
const SUBJECT_ID = "ticket-subject";
const DESCRIPTION_ID = "ticket-description";
const SUBJECT_ERROR_ID = "ticket-subject-error";
const DESCRIPTION_ERROR_ID = "ticket-description-error";
const SUMMARY_ID = "ticket-error-summary";
const ATTACH_REASON_ID = "ticket-attachment-reason";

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

// The P-12 form is a client leaf. The server action owns validation and the
// redirect; this leaf keeps the typed values, the server key and the focus
// behaviour the code-time list requires.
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
  const summaryRef = useRef<HTMLDivElement>(null);

  const fieldErrors = state.status === "error" ? state.fieldErrors : {};
  const hasFieldErrors = Boolean(
    fieldErrors.subject || fieldErrors.description,
  );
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
      className="flex flex-col gap-6"
    >
      <input type="hidden" name="orgSlug" value={organizationSlug} />
      <input type="hidden" name="idempotencyKey" value={key} />

      {hasFieldErrors ? (
        <div
          id={SUMMARY_ID}
          ref={summaryRef}
          role="alert"
          tabIndex={-1}
          className="rounded-xl border border-destructive/40 bg-muted px-4 py-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <p className="text-[13px] leading-5 font-medium text-foreground">
            Check your request and try again.
          </p>
          <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-[13px] leading-5 text-muted-foreground">
            {fieldErrors.subject ? (
              <li>
                <a
                  href={`#${SUBJECT_ID}`}
                  className="underline underline-offset-4 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  onClick={(event) => {
                    event.preventDefault();
                    focusField(SUBJECT_ID);
                  }}
                >
                  {fieldErrors.subject}
                </a>
              </li>
            ) : null}
            {fieldErrors.description ? (
              <li>
                <a
                  href={`#${DESCRIPTION_ID}`}
                  className="underline underline-offset-4 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  onClick={(event) => {
                    event.preventDefault();
                    focusField(DESCRIPTION_ID);
                  }}
                >
                  {fieldErrors.description}
                </a>
              </li>
            ) : null}
          </ul>
        </div>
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
          className="[@media(pointer:coarse)]:h-11"
        />
        {fieldErrors.subject ? (
          <p
            id={SUBJECT_ERROR_ID}
            role="alert"
            className="text-[13px] leading-5 text-destructive"
          >
            {fieldErrors.subject}
          </p>
        ) : null}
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
        {fieldErrors.description ? (
          <p
            id={DESCRIPTION_ERROR_ID}
            role="alert"
            className="text-[13px] leading-5 text-destructive"
          >
            {fieldErrors.description}
          </p>
        ) : null}
      </div>

      <div className="flex flex-col gap-2">
        <div>
          <Button
            type="button"
            variant="outline"
            disabled
            aria-describedby={ATTACH_REASON_ID}
          >
            Add files
          </Button>
        </div>
        <p
          id={ATTACH_REASON_ID}
          className="text-[13px] leading-5 text-muted-foreground"
        >
          Adding files arrives in a later release.
        </p>
      </div>

      <div className="sticky bottom-0 z-10 -mx-4 mt-2 flex flex-col gap-2 border-t border-border bg-background px-4 py-3 md:static md:mx-0 md:flex-row md:items-center md:justify-end md:border-0 md:bg-transparent md:px-0 md:py-0">
        <Link
          href={`/o/${organizationSlug}/tickets`}
          className={buttonVariants({
            variant: "outline",
            className: "max-md:w-full [@media(pointer:coarse)]:h-11 md:w-auto",
          })}
        >
          Cancel
        </Link>
        <Button
          type="submit"
          disabled={pending}
          className="max-md:w-full [@media(pointer:coarse)]:h-11"
        >
          {pending ? "Submitting request" : "Submit request"}
        </Button>
        {pending ? (
          <p className="text-[13px] leading-5 text-muted-foreground md:ml-2">
            This takes a moment. Keep this page open.
          </p>
        ) : null}
      </div>
    </form>
  );
}
