import type { ChangeEvent, MouseEvent, ReactNode } from "react";
import { Button, buttonVariants } from "../../../components/ui/button";
import { cn } from "cn";
import {
  ATTACHMENT_ADD_LABEL,
  ATTACHMENT_HELD_HELPER,
  ATTACHMENT_INPUT_ACCEPT,
  ATTACHMENT_LIMITS_COPY,
  ATTACHMENT_REMOVE_LABEL,
  ATTACHMENT_RETRY_LABEL,
  ATTACHMENT_UPLOADED_LABEL,
  clampProgress,
  formatAttachmentSize,
  formatUploadingSummary,
} from "./attachment-copy";
import type { AttachmentFileState } from "./attachment-state";

export type AttachmentFieldProps = {
  idPrefix: string;
  showLimits?: boolean;
  files?: readonly AttachmentFileState[];
  disabled?: boolean;
  onAddFiles?: (files: File[]) => void;
  onRemove?: (key: string) => void;
  onRetry?: (key: string) => void;
};

// The pure attachment control. It renders its own labelled file input and rows
// only: hidden attachmentIds belong to the live form wrappers, and this module
// never imports actions or storage.
export function AttachmentField({
  idPrefix,
  showLimits = false,
  files = [],
  disabled = false,
  onAddFiles,
  onRemove,
  onRetry,
}: AttachmentFieldProps): ReactNode {
  const inputId = `${idPrefix}-input`;
  const limitsId = `${idPrefix}-limits`;
  const uploadingCount = files.filter(
    (file) => file.status === "uploading",
  ).length;

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const selected = input.files ? Array.from(input.files) : [];
    input.value = "";
    if (selected.length > 0) {
      onAddFiles?.(selected);
    }
  }

  function focusInputAfterRemove(event: MouseEvent<HTMLButtonElement>) {
    const field = event.currentTarget.closest("[data-attachment-field]");
    field?.querySelector<HTMLInputElement>('input[type="file"]')?.focus();
  }

  return (
    <div data-attachment-field className="flex min-w-0 flex-col gap-2">
      {showLimits ? (
        <p
          id={limitsId}
          className="text-[13px] leading-5 text-muted-foreground"
        >
          {ATTACHMENT_LIMITS_COPY}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative inline-flex">
          <input
            id={inputId}
            type="file"
            multiple
            accept={ATTACHMENT_INPUT_ACCEPT}
            disabled={disabled}
            onChange={handleChange}
            aria-describedby={showLimits ? limitsId : undefined}
            className="peer sr-only"
          />
          <label
            htmlFor={inputId}
            data-attachment-add
            className={cn(
              buttonVariants({ variant: "outline" }),
              "cursor-pointer peer-focus-visible:outline-2 peer-focus-visible:outline-solid peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus peer-disabled:pointer-events-none peer-disabled:border-transparent peer-disabled:bg-surface peer-disabled:text-disabled",
            )}
          >
            {ATTACHMENT_ADD_LABEL}
          </label>
        </div>
        {uploadingCount > 0 ? (
          <p
            data-attachment-summary
            className="text-[13px] leading-5 text-muted-foreground"
          >
            {formatUploadingSummary(uploadingCount)}
          </p>
        ) : null}
      </div>

      {files.length > 0 ? (
        <ul
          data-attachment-list
          className="m-0 flex list-none flex-col gap-2 p-0"
        >
          {files.map((file) => {
            const size = formatAttachmentSize(file.sizeBytes);
            const progress = clampProgress(file.progress);
            const rowDisabled = disabled || Boolean(file.busy);
            const showRetry = file.status === "rejected" && file.retryable;
            return (
              <li
                key={file.key}
                data-attachment-file
                data-status={file.status}
                data-attachment-name={file.name}
                className="flex min-w-0 flex-col gap-1 rounded-lg border border-border p-3"
              >
                <div className="flex min-w-0 items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="min-w-0 break-all text-[13px] leading-5 font-medium text-foreground">
                      {file.name}
                    </p>
                    <p className="text-[13px] leading-5 text-muted-foreground">
                      {size}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {file.status === "uploaded" ? (
                      <span className="mr-1 text-[13px] leading-5 text-muted-foreground">
                        {ATTACHMENT_UPLOADED_LABEL}
                      </span>
                    ) : null}
                    {showRetry ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={rowDisabled}
                        aria-label={`${ATTACHMENT_RETRY_LABEL} ${file.name}`}
                        onClick={() => onRetry?.(file.key)}
                        className="[@media(pointer:coarse)]:h-11"
                      >
                        {ATTACHMENT_RETRY_LABEL}
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={rowDisabled}
                      aria-label={`${ATTACHMENT_REMOVE_LABEL} ${file.name}`}
                      onClick={(event) => {
                        onRemove?.(file.key);
                        focusInputAfterRemove(event);
                      }}
                      className="[@media(pointer:coarse)]:h-11"
                    >
                      {ATTACHMENT_REMOVE_LABEL}
                    </Button>
                  </div>
                </div>

                {file.status === "uploading" ? (
                  <div className="flex min-w-0 items-center gap-2">
                    <progress
                      value={progress}
                      max={100}
                      aria-label={`Uploading ${file.name}`}
                      aria-valuenow={progress}
                      aria-valuemax={100}
                      aria-valuetext={`${progress}%`}
                      className="h-2 min-w-0 flex-1 accent-primary"
                    >
                      {progress}%
                    </progress>
                    <span className="shrink-0 text-[13px] leading-5 tabular-nums text-muted-foreground">
                      {progress}%
                    </span>
                  </div>
                ) : null}

                {file.notice ? (
                  <p
                    data-attachment-notice
                    className="text-[13px] leading-5 text-error"
                  >
                    {file.notice}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

// One held-helper line shared by the live forms.
export function HeldHelper({ id }: { id: string }): ReactNode {
  return (
    <p id={id} className="text-[13px] leading-5 text-muted-foreground">
      {ATTACHMENT_HELD_HELPER}
    </p>
  );
}
