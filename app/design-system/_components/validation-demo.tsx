"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { cn } from "cn";
import { CircleCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { people } from "@/app/design-system/_data/content";
import { CAP, FOCUS_RING, PANEL } from "./vocabulary";

type FieldName = "email" | "subject" | "assignee";

type FieldErrors = Partial<Record<FieldName, string>>;

const FIELD_ORDER: FieldName[] = ["email", "subject", "assignee"];

const FIELD_IDS: Record<FieldName, string> = {
  email: "validation-email",
  subject: "validation-subject",
  assignee: "validation-assignee",
};

const ERROR_IDS: Record<FieldName, string> = {
  email: "validation-email-error",
  subject: "validation-subject-error",
  assignee: "validation-assignee-error",
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function ValidationDemo() {
  const [email, setEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [assignee, setAssignee] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saved, setSaved] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const summaryRef = useRef<HTMLDivElement>(null);

  const invalidFields = FIELD_ORDER.filter((field) => errors[field]);

  useEffect(() => {
    if (attempt === 0) {
      return;
    }

    summaryRef.current?.focus();
  }, [attempt]);

  const clearError = (field: FieldName) => {
    setSaved(false);
    setErrors((previous) => {
      if (!previous[field]) {
        return previous;
      }

      const next = { ...previous };
      delete next[field];

      return next;
    });
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const next: FieldErrors = {};

    if (!EMAIL_PATTERN.test(email.trim())) {
      next.email = "Enter a valid email address.";
    }

    if (subject.trim().length < 3) {
      next.subject = "Subject must be at least 3 characters.";
    }

    if (!assignee) {
      next.assignee = "Choose an assignee.";
    }

    setErrors(next);

    if (FIELD_ORDER.some((field) => next[field])) {
      setSaved(false);
      setAttempt((count) => count + 1);

      return;
    }

    setSaved(true);
  };

  return (
    <form noValidate onSubmit={handleSubmit} className="max-w-xl space-y-4">
      {invalidFields.length > 0 ? (
        <div
          ref={summaryRef}
          aria-labelledby="validation-summary-heading"
          tabIndex={-1}
          className={cn(
            "rounded-xl border border-destructive/40 bg-destructive/10 p-3",
            FOCUS_RING,
          )}
        >
          <p
            id="validation-summary-heading"
            className="text-[13px] leading-5 font-semibold text-destructive"
          >
            {invalidFields.length === 1
              ? "1 field needs attention"
              : `${invalidFields.length} fields need attention`}
          </p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-[13px] leading-5">
            {invalidFields.map((field) => (
              <li key={field}>
                <a
                  href={`#${FIELD_IDS[field]}`}
                  className="text-destructive underline underline-offset-2"
                >
                  {errors[field]}
                </a>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="space-y-1.5">
        <Label htmlFor={FIELD_IDS.email}>Email</Label>
        <Input
          id={FIELD_IDS.email}
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            clearError("email");
          }}
          aria-invalid={errors.email ? true : undefined}
          aria-describedby={errors.email ? ERROR_IDS.email : undefined}
        />
        {errors.email ? (
          <p
            id={ERROR_IDS.email}
            className="text-[13px] leading-5 text-destructive"
          >
            {errors.email}
          </p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={FIELD_IDS.subject}>Subject</Label>
        <Input
          id={FIELD_IDS.subject}
          value={subject}
          onChange={(event) => {
            setSubject(event.target.value);
            clearError("subject");
          }}
          aria-invalid={errors.subject ? true : undefined}
          aria-describedby={errors.subject ? ERROR_IDS.subject : undefined}
        />
        {errors.subject ? (
          <p
            id={ERROR_IDS.subject}
            className="text-[13px] leading-5 text-destructive"
          >
            {errors.subject}
          </p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={FIELD_IDS.assignee}>Assignee</Label>
        <Select
          items={people.map((person) => ({
            value: person.id,
            label: person.name,
          }))}
          value={assignee === "" ? null : assignee}
          onValueChange={(value) => {
            setAssignee(value ?? "");
            clearError("assignee");
          }}
        >
          <SelectTrigger
            id={FIELD_IDS.assignee}
            aria-invalid={errors.assignee ? true : undefined}
            aria-describedby={errors.assignee ? ERROR_IDS.assignee : undefined}
            className="w-full"
          >
            <SelectValue placeholder="Choose an assignee" />
          </SelectTrigger>
          <SelectContent>
            {people.map((person) => (
              <SelectItem key={person.id} value={person.id}>
                {person.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {errors.assignee ? (
          <p
            id={ERROR_IDS.assignee}
            className="text-[13px] leading-5 text-destructive"
          >
            {errors.assignee}
          </p>
        ) : null}
      </div>

      <Button type="submit">Create ticket</Button>

      {saved ? (
        <div
          role="status"
          className={cn(PANEL, "flex items-start gap-2 bg-muted p-3")}
        >
          <CircleCheck
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0 text-success"
          />
          <div>
            <p className="text-[13px] leading-5 font-medium text-foreground">
              Draft ticket saved
            </p>
            <p className={CAP}>
              No errors found: the email is well formed, the subject is long
              enough and the ticket has an assignee.
            </p>
          </div>
        </div>
      ) : null}
    </form>
  );
}
