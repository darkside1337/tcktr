"use client";

import type { FormEvent } from "react";
import { useTranslations } from "next-intl";
import { cn } from "cn";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

export type DemoReplyComposerProps = {
  /** Called with the trimmed reply body when the form submits. */
  onSend?: (body: string) => void;
  /** Holds the field and Send reply while a send is pending. */
  disabled?: boolean;
  /** Initial reply text. */
  defaultValue?: string;
  /** Validation message shown in the tk-area-error target. */
  error?: string | null;
  className?: string;
};

export function DemoReplyComposer({
  onSend,
  disabled = false,
  defaultValue,
  error,
  className,
}: DemoReplyComposerProps) {
  const t = useTranslations();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled) return;
    const formData = new FormData(event.currentTarget);
    const body = String(formData.get("body") ?? "").trim();
    if (!body) return;
    onSend?.(body);
  }

  return (
    <form
      aria-label={t("Demo.composer.formLabel")}
      aria-busy={disabled || undefined}
      onSubmit={handleSubmit}
      className={cn(
        "flex w-full flex-col gap-4 border-t border-border pt-4 font-sans",
        className,
      )}
    >
      <div className="flex flex-col gap-2">
        <label
          htmlFor="tk-demo-reply-body"
          className="text-[13px] leading-5 font-medium text-on-surface-variant"
        >
          {t("Demo.composer.label")}
        </label>
        <Textarea
          id="tk-demo-reply-body"
          name="body"
          rows={3}
          defaultValue={defaultValue}
          disabled={disabled}
          placeholder={t("Demo.composer.placeholder")}
          aria-describedby="tk-area-error"
          aria-invalid={error ? true : undefined}
          className="min-h-24 text-base"
        />
        {error ? (
          <span
            id="tk-area-error"
            role="alert"
            className="m-0 text-[13px] leading-5 text-error"
          >
            {error}
          </span>
        ) : (
          <span id="tk-area-error" hidden />
        )}
      </div>

      <div className="flex flex-col items-stretch gap-2 md:flex-row md:items-center md:justify-between md:gap-4">
        <p className="m-0 text-[13px] leading-5 text-on-surface-variant">
          {t("Demo.uploads.off")}
        </p>
        <Button
          type="submit"
          variant={disabled ? "held" : "default"}
          disabled={disabled}
          className="w-full md:w-auto"
        >
          {t("Demo.composer.send")}
        </Button>
      </div>
    </form>
  );
}
