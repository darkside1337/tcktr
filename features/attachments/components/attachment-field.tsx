import type { ChangeEvent, MouseEvent, ReactNode } from "react";
import { File as FileIcon, Paperclip, Upload } from "lucide-react";
import { Button, buttonVariants } from "../../../components/ui/button";
import { cn } from "cn";
import {
  ATTACHMENT_ADD_LABEL,
  ATTACHMENT_CHOOSE_FILES_LABEL,
  ATTACHMENT_DROPZONE_HINT,
  ATTACHMENT_DROPZONE_LABEL,
  ATTACHMENT_HELD_HELPER,
  ATTACHMENT_INPUT_ACCEPT,
  ATTACHMENT_LIMITS_COPY,
  ATTACHMENT_LIMITS_WITH_TYPES_COPY,
  ATTACHMENT_REMOVE_LABEL,
  ATTACHMENT_RETRY_LABEL,
  ATTACHMENT_UPLOADED_STATUS_LABEL,
  attachmentRejectionLine,
  attachmentRejectionTag,
  clampProgress,
  formatAttachmentSize,
  formatUploadProgress,
  formatUploadingSummary,
} from "./attachment-copy";
import type { AttachmentFileState } from "./attachment-state";

export type AttachmentFieldVariant = "dropzone" | "composer";

export type AttachmentFieldProps = {
  idPrefix: string;
  variant?: AttachmentFieldVariant;
  addLabel?: string;
  label?: string | null;
  showLimits?: boolean;
  showTypes?: boolean;
  files?: readonly AttachmentFileState[];
  // Draft-level notice (e.g. server-dropped expired ids). Rendered visibly in
  // the field and announced politely by its own live region.
  draftNotice?: string | null;
  disabled?: boolean;
  onAddFiles?: (files: File[]) => void;
  onRemove?: (key: string) => void | Promise<void>;
  onRetry?: (key: string) => void;
};

// Latest-removal token per mounted field, so a slow server-backed removal
// superseded by a newer click (or by unmount) cannot steal focus back.
const focusTokens = new WeakMap<Element, number>();

function isFocusSuperseded(field: Element | null, token: number): boolean {
  return field !== null && focusTokens.get(field) !== token;
}

function isFieldDisconnected(field: Element | null): boolean {
  return field !== null && "isConnected" in field && !field.isConnected;
}

// Defer until the removal has rendered: removing the sole uploading row
// unmounts the summary (and remounts the P-12 dropzone) on that render,
// so a synchronous focus move would land on an element about to leave
// the tree and drop to <body>. A server-backed removal (a row that
// already has an attachmentId) only lands when its promise settles, so
// the decision itself waits for that settle, still inside a frame so
// the settled render has committed. Decide from the post-removal tree:
// dropzone input first (its peer-focus ring is the visible indicator),
// else the still-mounted uploading summary (while uploading on P-12 the
// dropzone label is unmounted, so the sr-only input would take focus
// with no visible indicator), else the composer trigger's input.
function decidePostRemovalFocus(field: Element | null, token: number): void {
  if (!field || isFocusSuperseded(field, token) || isFieldDisconnected(field)) {
    return;
  }
  if (field.querySelector("[data-attachment-dropzone]")) {
    field.querySelector<HTMLInputElement>('input[type="file"]')?.focus();
    return;
  }
  const summary = field.querySelector<HTMLElement>("[data-attachment-summary]");
  if (summary) {
    summary.focus();
    return;
  }
  field.querySelector<HTMLInputElement>('input[type="file"]')?.focus();
}

function schedulePostRemovalFocus(field: Element | null, token: number): void {
  if (isFocusSuperseded(field, token) || isFieldDisconnected(field)) {
    return;
  }
  requestAnimationFrame(() => decidePostRemovalFocus(field, token));
}

function focusInputAfterRemove(
  event: MouseEvent<HTMLButtonElement>,
  removal?: void | Promise<void>,
) {
  const field = event.currentTarget.closest("[data-attachment-field]");
  const token = field ? (focusTokens.get(field) ?? 0) + 1 : 0;
  if (field) {
    focusTokens.set(field, token);
  }
  if (removal && typeof removal.then === "function") {
    void removal.then(
      () => schedulePostRemovalFocus(field, token),
      () => schedulePostRemovalFocus(field, token),
    );
  } else {
    schedulePostRemovalFocus(field, token);
  }
}

function handleFileSelection(
  event: ChangeEvent<HTMLInputElement>,
  onAddFiles?: (files: File[]) => void,
): void {
  const input = event.currentTarget;
  const selected = input.files ? Array.from(input.files) : [];
  input.value = "";
  if (selected.length > 0) {
    onAddFiles?.(selected);
  }
}

function renderFileInput({
  inputId,
  limitsId,
  isDropzone,
  showLimits,
  addLabel,
  disabled,
  onAddFiles,
}: {
  inputId: string;
  limitsId: string;
  isDropzone: boolean;
  showLimits: boolean;
  addLabel: string;
  disabled: boolean;
  onAddFiles?: (files: File[]) => void;
}): ReactNode {
  return (
    <input
      id={inputId}
      type="file"
      multiple
      accept={ATTACHMENT_INPUT_ACCEPT}
      disabled={disabled}
      onChange={(event) => handleFileSelection(event, onAddFiles)}
      aria-label={isDropzone ? addLabel : undefined}
      aria-describedby={showLimits ? limitsId : undefined}
      className="peer sr-only"
    />
  );
}

function renderFieldLabel({
  isDropzone,
  labelId,
  label,
}: {
  isDropzone: boolean;
  labelId: string;
  label: string | null;
}): ReactNode {
  if (!(isDropzone && label)) {
    return null;
  }
  return (
    <p
      id={labelId}
      className="text-[13px] leading-5 font-medium text-foreground"
    >
      {label}
    </p>
  );
}

function renderLimitsLine({
  showLimits,
  limitsId,
  limitsCopy,
}: {
  showLimits: boolean;
  limitsId: string;
  limitsCopy: string;
}): ReactNode {
  if (!showLimits) {
    return null;
  }
  return (
    <p id={limitsId} className="text-[13px] leading-5 text-muted-foreground">
      {limitsCopy}
    </p>
  );
}

function renderDropzone({
  inputId,
  addLabel,
  hasRejected,
}: {
  inputId: string;
  addLabel: string;
  hasRejected: boolean;
}): ReactNode {
  return (
    <label
      htmlFor={inputId}
      data-attachment-add
      data-attachment-dropzone
      className={cn(
        "flex cursor-pointer flex-col items-center gap-2 rounded-md border border-dashed px-4 py-6 text-center outline-none peer-focus-visible:outline-2 peer-focus-visible:outline-solid peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus peer-disabled:pointer-events-none peer-disabled:opacity-60 [@media(pointer:coarse)]:min-h-11",
        hasRejected
          ? "border-error text-error"
          : "border-control text-foreground",
      )}
    >
      <Upload
        aria-hidden="true"
        focusable={false}
        className="size-5 shrink-0"
      />
      <span className="text-[13px] leading-5">{ATTACHMENT_DROPZONE_HINT}</span>
      <span
        className={cn(
          buttonVariants({ variant: "secondary" }),
          "pointer-events-none",
        )}
      >
        {addLabel}
      </span>
    </label>
  );
}

function renderComposerTrigger({
  inputId,
  addLabel,
}: {
  inputId: string;
  addLabel: string;
}): ReactNode {
  return (
    <label
      htmlFor={inputId}
      data-attachment-add
      className="inline-flex cursor-pointer items-center gap-1.5 self-start text-[13px] leading-5 font-medium text-foreground outline-none hover:underline peer-focus-visible:outline-2 peer-focus-visible:outline-solid peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus peer-disabled:pointer-events-none peer-disabled:text-disabled [@media(pointer:coarse)]:min-h-11"
    >
      <Paperclip
        aria-hidden="true"
        focusable={false}
        className="size-4 shrink-0"
      />
      {addLabel}
    </label>
  );
}

function renderUploadingSummary(uploadingCount: number): ReactNode {
  if (uploadingCount === 0) {
    return null;
  }
  return (
    <p
      data-attachment-summary
      tabIndex={-1}
      className="text-[13px] leading-5 font-medium text-foreground outline-none focus:outline-2 focus:outline-solid focus:outline-offset-2 focus:outline-focus"
    >
      {formatUploadingSummary(uploadingCount)}
    </p>
  );
}

function renderRejectionRows(
  rejectionRows: readonly AttachmentFileState[],
): ReactNode {
  return rejectionRows.map((file) => (
    <p
      key={file.key}
      data-attachment-rejection
      className="flex min-w-0 items-start gap-1.5 text-[13px] leading-5 text-error"
    >
      <span aria-hidden="true" className="shrink-0">
        ⚠
      </span>
      <span>
        {attachmentRejectionLine(
          file.reason ?? "type",
          file.name,
          file.sizeBytes,
        )}
      </span>
    </p>
  ));
}

function renderFileGlyph(status: AttachmentFileState["status"]): ReactNode {
  return status === "uploading" ? (
    <Paperclip
      aria-hidden="true"
      focusable={false}
      className="size-4 shrink-0 text-muted-foreground"
    />
  ) : (
    <FileIcon
      aria-hidden="true"
      focusable={false}
      className="size-4 shrink-0 text-muted-foreground"
    />
  );
}

function renderFileStatusMeta(
  file: AttachmentFileState,
  progress: number,
): ReactNode {
  return (
    <>
      {file.status === "uploaded" ? (
        <span className="shrink-0 text-[13px] leading-5 font-medium text-success">
          {ATTACHMENT_UPLOADED_STATUS_LABEL}
        </span>
      ) : null}
      {file.status === "uploading" ? (
        <span className="shrink-0 text-[13px] leading-5 tabular-nums text-muted-foreground">
          {progress}%
        </span>
      ) : null}
    </>
  );
}

function renderFileTag(file: AttachmentFileState): ReactNode {
  const tag =
    file.status === "rejected"
      ? attachmentRejectionTag(file.reason)
      : undefined;
  return tag ? (
    <span className="shrink-0 rounded border border-error px-1.5 py-0.5 text-[11px] leading-4 font-medium text-error">
      {tag}
    </span>
  ) : null;
}

function renderFileRowActions({
  file,
  disabled,
  onRemove,
  onRetry,
}: {
  file: AttachmentFileState;
  disabled: boolean;
  onRemove?: (key: string) => void | Promise<void>;
  onRetry?: (key: string) => void;
}): ReactNode {
  const rowDisabled = disabled || Boolean(file.busy);
  const showRetry = file.status === "rejected" && file.retryable;
  return (
    <div className="flex shrink-0 items-center gap-1">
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
      {/* Quiet Remove stays while uploading: it aborts the XHR. */}
      <Button
        type="button"
        variant="ghost"
        size="sm"
        disabled={rowDisabled}
        aria-label={`${ATTACHMENT_REMOVE_LABEL} ${file.name}`}
        onClick={(event) => {
          focusInputAfterRemove(event, onRemove?.(file.key));
        }}
        className="[@media(pointer:coarse)]:h-11"
      >
        {ATTACHMENT_REMOVE_LABEL}
      </Button>
    </div>
  );
}

function renderUploadingProgress(
  file: AttachmentFileState,
  progress: number,
): ReactNode {
  if (file.status !== "uploading") {
    return null;
  }
  const loadedBytes =
    file.loadedBytes ?? Math.round((file.sizeBytes * progress) / 100);
  return (
    <>
      <progress
        value={progress}
        max={100}
        aria-label={`Uploading ${file.name}`}
        aria-valuenow={progress}
        aria-valuemax={100}
        aria-valuetext={`${progress}%`}
        className={cn(
          "h-1 w-full",
          progress >= 100 ? "accent-success" : "accent-primary",
        )}
      >
        {progress}%
      </progress>
      <p className="text-right text-[13px] leading-5 tabular-nums text-muted-foreground">
        {formatUploadProgress(loadedBytes, file.sizeBytes)}
      </p>
    </>
  );
}

function renderDraftNotice(notice: string | null | undefined): ReactNode {
  if (!notice) {
    return null;
  }
  return (
    <p
      data-attachment-draft-notice
      role="status"
      className="text-[13px] leading-5 text-error"
    >
      {notice}
    </p>
  );
}

function renderInlineNotice(file: AttachmentFileState): ReactNode {
  if (!file.notice) {
    return null;
  }
  if (file.status === "rejected" && file.reason) {
    return null;
  }
  return (
    <p data-attachment-notice className="text-[13px] leading-5 text-error">
      {file.notice}
    </p>
  );
}

function renderAttachmentFileRow({
  file,
  disabled,
  onRemove,
  onRetry,
}: {
  file: AttachmentFileState;
  disabled: boolean;
  onRemove?: (key: string) => void | Promise<void>;
  onRetry?: (key: string) => void;
}): ReactNode {
  const progress = clampProgress(file.progress);
  return (
    <li
      key={file.key}
      data-attachment-file
      data-status={file.status}
      data-attachment-name={file.name}
      className="flex min-w-0 flex-col gap-1 py-2"
    >
      <div className="flex min-w-0 items-center gap-2">
        {renderFileGlyph(file.status)}
        <p
          title={file.name}
          className="min-w-0 flex-1 truncate text-[13px] leading-5 font-medium text-foreground"
        >
          {file.name}
        </p>
        <span className="shrink-0 text-[13px] leading-5 tabular-nums text-muted-foreground">
          {formatAttachmentSize(file.sizeBytes)}
        </span>
        {renderFileStatusMeta(file, progress)}
        {renderFileTag(file)}
        {renderFileRowActions({ file, disabled, onRemove, onRetry })}
      </div>

      {renderUploadingProgress(file, progress)}
      {renderInlineNotice(file)}
    </li>
  );
}

function renderAttachmentList({
  files,
  disabled,
  onRemove,
  onRetry,
}: {
  files: readonly AttachmentFileState[];
  disabled: boolean;
  onRemove?: (key: string) => void | Promise<void>;
  onRetry?: (key: string) => void;
}): ReactNode {
  if (files.length === 0) {
    return null;
  }
  return (
    <ul
      data-attachment-list
      className="m-0 flex list-none flex-col divide-y divide-border border-y border-border p-0"
    >
      {files.map((file) =>
        renderAttachmentFileRow({ file, disabled, onRemove, onRetry }),
      )}
    </ul>
  );
}

// The pure attachment control. It renders its own labelled file input and rows
// only: hidden attachmentIds belong to the live form wrappers, and this module
// never imports actions or storage. `variant` defaults to "composer" (legacy
// trigger) so existing consumers compile unchanged; Wave 2 passes "dropzone"
// on P-12 and explicit surface `addLabel`s in the composers.
export function AttachmentField({
  idPrefix,
  variant = "composer",
  addLabel,
  label,
  showLimits = false,
  showTypes,
  files = [],
  draftNotice,
  disabled = false,
  onAddFiles,
  onRemove,
  onRetry,
}: AttachmentFieldProps): ReactNode {
  const inputId = `${idPrefix}-input`;
  const limitsId = `${idPrefix}-limits`;
  const labelId = `${idPrefix}-label`;
  const isDropzone = variant === "dropzone";
  const resolvedAddLabel =
    addLabel ??
    (isDropzone ? ATTACHMENT_CHOOSE_FILES_LABEL : ATTACHMENT_ADD_LABEL);
  const resolvedLabel = label === undefined ? ATTACHMENT_DROPZONE_LABEL : label;
  const resolvedShowTypes = showTypes ?? isDropzone;
  const limitsCopy = resolvedShowTypes
    ? ATTACHMENT_LIMITS_WITH_TYPES_COPY
    : ATTACHMENT_LIMITS_COPY;
  const uploadingCount = files.filter(
    (file) => file.status === "uploading",
  ).length;
  const hasRejected = files.some((file) => file.status === "rejected");
  const showDropzone = isDropzone && uploadingCount === 0;
  const rejectionRows = files.filter(
    (file) => file.status === "rejected" && file.reason,
  );

  return (
    <div
      data-attachment-field
      data-variant={variant}
      className="flex min-w-0 flex-col gap-2"
    >
      {renderFileInput({
        inputId,
        limitsId,
        isDropzone,
        showLimits,
        addLabel: resolvedAddLabel,
        disabled,
        onAddFiles,
      })}

      {renderFieldLabel({
        isDropzone,
        labelId,
        label: resolvedLabel,
      })}

      {renderLimitsLine({ showLimits, limitsId, limitsCopy })}

      {showDropzone
        ? renderDropzone({
            inputId,
            addLabel: resolvedAddLabel,
            hasRejected,
          })
        : null}

      {!isDropzone
        ? renderComposerTrigger({
            inputId,
            addLabel: resolvedAddLabel,
          })
        : null}

      {renderUploadingSummary(uploadingCount)}
      {renderDraftNotice(draftNotice)}
      {renderRejectionRows(rejectionRows)}
      {renderAttachmentList({ files, disabled, onRemove, onRetry })}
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
