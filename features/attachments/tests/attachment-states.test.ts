import {
  createElement,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { createTestTranslator } from "@/tests/support/i18n";
import {
  attachmentAddAttachmentLabel,
  attachmentAttachFileLabel,
  attachmentDownloadHref,
  attachmentDownloadLabel as downloadLabel,
  attachmentDroppedNotice as droppedNotice,
  attachmentRejectionLine as rejectionLine,
  attachmentRejectionNotice as rejectionNotice,
  attachmentRejectionTag as rejectionTag,
  attachmentSizeRejectionLine as sizeRejectionLine,
  attachmentUploadedAnnouncement as uploadedAnnouncement,
  formatAttachmentSize,
  formatUploadProgress as uploadProgress,
  formatUploadingSummary as uploadingSummary,
} from "@/features/attachments/components/attachment-copy";
import {
  AttachmentField,
  type AttachmentFieldProps,
} from "@/features/attachments/components/attachment-field";
import { AttachmentRow } from "@/features/attachments/components/attachment-row";
import {
  attachmentDraftSummary,
  hiddenAttachmentIds,
  pruneDroppedAttachmentRows,
  rejectedRow,
  removeFailedRow,
  removeFailedUploadingRow,
  serverAttachmentIds,
  transientFailureRow,
  uploadedRow,
  type AttachmentFileState,
} from "@/features/attachments/components/attachment-state";
import type { AttachmentSummary } from "@/features/attachments/schemas";
import { ReplyComposer } from "@/features/conversations/components/reply-composer";
import { AttachmentSessionNotice } from "@/features/attachments/components/attachment-session-notice";
import { MessageEntry } from "@/features/conversations/components/message-entry";
import { RequestComposer } from "@/features/tickets/components/request-composer";

// The English copy stays the assertion contract; it now comes from the
// catalog the components read, never from a second hard-coded list.
const t = createTestTranslator();
const ATTACHMENT_ADD_LABEL = t("Attachments.field.addFiles");
const ATTACHMENT_CHOOSE_FILES_LABEL = t("Attachments.field.chooseFiles");
const ATTACHMENT_DROPZONE_HINT = t("Attachments.field.dropzoneHint");
const ATTACHMENT_DROPZONE_LABEL = t("Attachments.field.dropzoneLabel");
const ATTACHMENT_HELD_HELPER = t("Attachments.field.heldHelper");
const ATTACHMENT_LIMITS_COPY = t("Attachments.field.limits");
const ATTACHMENT_LIMITS_WITH_TYPES_COPY = t(
  "Attachments.field.limitsWithTypes",
);
const ATTACHMENT_REMOVE_FAILED_COPY = t("Attachments.Errors.removeFailed");
const ATTACHMENT_REMOVE_LABEL = t("Attachments.field.remove");
const ATTACHMENT_RETRY_LABEL = t("Attachments.field.retry");
const ATTACHMENT_SESSION_EXPIRED_COPY = t("Attachments.Errors.sessionExpired");
const ATTACHMENT_TOO_LARGE_TAG = t("Attachments.field.tooLargeTag");
const ATTACHMENT_TYPES_COPY = t("Attachments.field.types");
const ATTACHMENT_UPLOADED_LABEL = t("Attachments.field.uploaded");
const ATTACHMENT_UPLOAD_FAILED_COPY = t("Attachments.Errors.uploadFailed");
const ATTACHMENT_REMOVE_CONFLICT_COPY = t("Attachments.Errors.removeConflict");

const attachmentDownloadLabel = (name: string, size: string) =>
  downloadLabel(t, name, size);
const attachmentDroppedNotice = (count: number) => droppedNotice(t, count);
const attachmentRejectionLine = (
  reason: Parameters<typeof rejectionLine>[1],
  name: string,
  sizeBytes: number,
) => rejectionLine(t, reason, name, sizeBytes);
const attachmentRejectionNotice = (
  reason: Parameters<typeof rejectionNotice>[1],
) => rejectionNotice(t, reason);
const attachmentRejectionTag = (reason: Parameters<typeof rejectionTag>[1]) =>
  rejectionTag(t, reason);
const attachmentSizeRejectionLine = (name: string, sizeBytes: number) =>
  sizeRejectionLine(t, name, sizeBytes);
const attachmentUploadedAnnouncement = (name: string) =>
  uploadedAnnouncement(t, name);
const formatUploadProgress = (loaded: number, size: number) =>
  uploadProgress(t, loaded, size);
const formatUploadingSummary = (count: number) => uploadingSummary(t, count);

const FILE: File = new File(["hello"], "report.pdf", {
  type: "application/pdf",
});

function baseRow(
  overrides: Partial<AttachmentFileState> = {},
): AttachmentFileState {
  return {
    key: "row-1",
    name: "report.pdf",
    sizeBytes: 1536,
    status: "uploading",
    progress: 42,
    ...overrides,
  };
}

function uploadedSummary(
  overrides: Partial<AttachmentSummary> = {},
): AttachmentSummary {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    originalFilename: "report.pdf",
    contentType: "application/pdf",
    sizeBytes: 1536,
    ...overrides,
  };
}

function field(props: Partial<AttachmentFieldProps> = {}) {
  return createElement(AttachmentField, {
    idPrefix: "field",
    ...props,
  });
}

function allElements(
  node: ReactNode,
  out: ReactElement[] = [],
): ReactElement[] {
  if (Array.isArray(node)) {
    for (const child of node) allElements(child, out);
    return out;
  }
  if (!isValidElement(node)) return out;
  out.push(node);
  const children = (node.props as { children?: ReactNode }).children;
  if (children !== undefined) allElements(children, out);
  return out;
}

describe("attachment copy contract", () => {
  it("uses the exact limits, control and summary copy", () => {
    expect(ATTACHMENT_LIMITS_COPY).toBe(
      "Up to 5 files, 10 MB each, 25 MB in total.",
    );
    expect(ATTACHMENT_TYPES_COPY).toBe(
      "PNG, JPEG, WebP, GIF, PDF, TXT, CSV or MD.",
    );
    expect(ATTACHMENT_LIMITS_WITH_TYPES_COPY).toBe(
      "Up to 5 files, 10 MB each, 25 MB in total. PNG, JPEG, WebP, GIF, PDF, TXT, CSV or MD.",
    );
    expect(ATTACHMENT_ADD_LABEL).toBe("Add files");
    expect(ATTACHMENT_CHOOSE_FILES_LABEL).toBe("Choose files");
    expect(attachmentAttachFileLabel(t)).toBe("Attach file");
    expect(attachmentAddAttachmentLabel(t)).toBe("Add attachment");
    expect(ATTACHMENT_DROPZONE_LABEL).toBe("Attachments (optional)");
    expect(ATTACHMENT_DROPZONE_HINT).toBe("Drop files here or choose files");
    expect(ATTACHMENT_TOO_LARGE_TAG).toBe("Too large");
    expect(ATTACHMENT_REMOVE_LABEL).toBe("Remove");
    expect(ATTACHMENT_RETRY_LABEL).toBe("Try again");
    expect(ATTACHMENT_UPLOADED_LABEL).toBe("Uploaded");
    expect(ATTACHMENT_HELD_HELPER).toBe("Wait for the uploads to finish.");
    expect(ATTACHMENT_SESSION_EXPIRED_COPY).toBe(
      "Your session has expired. Sign in again and try again.",
    );
    expect(formatUploadingSummary(1)).toBe("Uploading 1 file");
    expect(formatUploadingSummary(2)).toBe("Uploading 2 files");
    expect(attachmentDownloadLabel("report.pdf", "1.5 KB")).toBe(
      "Download report.pdf 1.5 KB",
    );
    expect(attachmentUploadedAnnouncement("report.pdf")).toBe(
      "report.pdf uploaded",
    );
  });

  it("resolves the composer attachment labels from the catalog per locale", () => {
    const ar = createTestTranslator("ar-u-ca-gregory-nu-latn");
    expect(attachmentAttachFileLabel(t)).toBe("Attach file");
    expect(attachmentAddAttachmentLabel(t)).toBe("Add attachment");
    expect(attachmentAttachFileLabel(ar)).toBe(
      ar("Attachments.field.attachFile"),
    );
    expect(attachmentAddAttachmentLabel(ar)).toBe(
      ar("Attachments.field.addAttachment"),
    );
    expect(attachmentAttachFileLabel(ar)).not.toBe("Attach file");
    expect(attachmentAddAttachmentLabel(ar)).not.toBe("Add attachment");
  });

  it("renders the session-expired notice with a Sign in link in the notice slot", () => {
    const html = renderToStaticMarkup(
      createElement(AttachmentSessionNotice, {
        signInHref:
          "/login?reason=session-expired&next=%2Fo%2Facme%2Ftickets%2F1",
      }),
    );

    expect(html).toContain(ATTACHMENT_SESSION_EXPIRED_COPY);
    expect(html).toContain('role="alert"');
    expect(html).toContain(
      'href="/login?reason=session-expired&amp;next=%2Fo%2Facme%2Ftickets%2F1"',
    );
    expect(html).toContain(">Sign in</a>");
  });

  it("builds the dropped-attachment notice in singular and plural", () => {
    expect(attachmentDroppedNotice(1)).toBe(
      "1 attachment expired and was removed, please re-add it.",
    );
    expect(attachmentDroppedNotice(2)).toBe(
      "2 attachments expired and were removed, please re-add them.",
    );
  });

  it("maps every rejection and failure reason to the exact Copy string", () => {
    expect(attachmentRejectionNotice("type")).toBe(
      "This file type is not supported. Use PNG, JPEG, WebP, GIF, PDF, TXT, CSV or MD.",
    );
    expect(attachmentRejectionNotice("size")).toBe(
      "Each file must be 10 MB or smaller.",
    );
    expect(attachmentRejectionNotice("too-many")).toBe(
      "You can add up to 5 files per message.",
    );
    expect(attachmentRejectionNotice("total-size")).toBe(
      "Files on one message can total 25 MB at most.",
    );
    expect(attachmentRejectionNotice("signature")).toBe(
      "This file's contents do not match its type.",
    );
    expect(attachmentRejectionNotice("quota")).toBe(
      "The organisation has reached its 500 MB storage limit. You can send without this file.",
    );
    expect(ATTACHMENT_UPLOAD_FAILED_COPY).toBe(
      "The file could not be uploaded. Try again.",
    );
    expect(ATTACHMENT_REMOVE_FAILED_COPY).toBe(
      "The file could not be removed. Try again.",
    );
    expect(ATTACHMENT_REMOVE_CONFLICT_COPY).toBe(
      "This file was already sent and can no longer be removed.",
    );
  });

  it("builds the frame size-rejection line and tag, keeping other reasons generic", () => {
    expect(
      attachmentSizeRejectionLine("contract-scan.pdf", 14 * 1024 * 1024),
    ).toBe("contract-scan.pdf is 14 MB. Each file must be 10 MB or less.");
    expect(
      attachmentRejectionLine("size", "contract-scan.pdf", 14 * 1024 * 1024),
    ).toBe("contract-scan.pdf is 14 MB. Each file must be 10 MB or less.");
    expect(attachmentRejectionLine("type", "bad.zip", 9000)).toBe(
      attachmentRejectionNotice("type"),
    );
    expect(attachmentRejectionTag("size")).toBe(ATTACHMENT_TOO_LARGE_TAG);
    expect(attachmentRejectionTag("type")).toBeUndefined();
    expect(attachmentRejectionTag("quota")).toBeUndefined();
  });

  it("formats loaded-of-total progress text", () => {
    expect(formatUploadProgress(1536, 3072)).toBe("1.5 KB of 3 KB");
    expect(formatUploadProgress(0, 1024)).toBe("0 B of 1 KB");
  });

  it("formats sizes deterministically at the 1024-based boundaries", () => {
    expect(formatAttachmentSize(0)).toBe("0 B");
    expect(formatAttachmentSize(512)).toBe("512 B");
    expect(formatAttachmentSize(1024)).toBe("1 KB");
    expect(formatAttachmentSize(1536)).toBe("1.5 KB");
    expect(formatAttachmentSize(1024 * 1024)).toBe("1 MB");
    expect(formatAttachmentSize(1.5 * 1024 * 1024)).toBe("1.5 MB");
    expect(formatAttachmentSize(10 * 1024 * 1024)).toBe("10 MB");
  });
});

describe("AttachmentField", () => {
  it("renders a labelled multiple accept-typed input that resets after selection", () => {
    const onAddFiles = vi.fn();
    const tree = AttachmentField({ idPrefix: "field", onAddFiles });
    const input = allElements(tree).find((element) => element.type === "input");

    expect(input).toBeDefined();
    const inputProps = input?.props as Record<string, unknown>;
    expect(inputProps.type).toBe("file");
    expect(inputProps.multiple).toBe(true);
    expect(inputProps.id).toBe("field-input");
    expect(inputProps.accept).toContain("image/png");
    expect(inputProps.accept).toContain("image/jpeg");
    expect(inputProps.accept).toContain("image/webp");
    expect(inputProps.accept).toContain("image/gif");
    expect(inputProps.accept).toContain("application/pdf");
    expect(inputProps.accept).toContain("text/plain");
    expect(inputProps.accept).toContain("text/csv");
    expect(inputProps.accept).toContain("text/markdown");
    expect(inputProps.accept).toContain(".txt");
    expect(inputProps.accept).toContain(".csv");
    expect(inputProps.accept).toContain(".md");

    const html = renderToStaticMarkup(field({ onAddFiles }));
    expect(html).toContain(`for="field-input"`);
    expect(html).toContain(ATTACHMENT_ADD_LABEL);

    const target = { files: [FILE], value: "C:\\fakepath\\report.pdf" };
    (inputProps.onChange as (event: unknown) => void)({
      currentTarget: target,
    });
    expect(target.value).toBe("");
    expect(onAddFiles).toHaveBeenCalledWith([FILE]);
  });

  it("shows the limits only when requested and omits them on P-12", () => {
    const shown = renderToStaticMarkup(field({ showLimits: true }));
    const hidden = renderToStaticMarkup(field({ showLimits: false }));

    expect(shown).toContain(ATTACHMENT_LIMITS_COPY);
    expect(hidden).not.toContain(ATTACHMENT_LIMITS_COPY);
  });

  it("never renders hidden inputs", () => {
    const html = renderToStaticMarkup(
      field({
        files: [
          baseRow({
            status: "uploaded",
            attachmentId: "11111111-1111-4111-8111-111111111111",
          }),
        ],
      }),
    );

    expect(html).not.toContain('type="hidden"');
    expect(html).not.toContain("attachmentIds");
  });

  it("renders uploading rows with an accessible progressbar, clamped percent and uploading summary", () => {
    const html = renderToStaticMarkup(
      field({
        files: [
          baseRow({ key: "a", name: "report.pdf", progress: 42 }),
          baseRow({ key: "b", name: "high.png", progress: 150 }),
          baseRow({ key: "c", name: "low.png", progress: -10 }),
        ],
      }),
    );

    expect(html).toContain("Uploading 3 files");
    expect(html).toContain(`aria-label="Uploading report.pdf"`);
    expect(html).toContain('aria-valuenow="42"');
    expect(html).toContain('aria-valuemax="100"');
    expect(html).toContain('aria-valuetext="42%"');
    expect(html).toContain("42%");
    expect(html).toContain("data-attachment-summary");
    expect(html).not.toContain("break-all");
    expect(html).toMatch(/<progress[^>]*value="42"[^>]*max="100"/);
    expect(html).toContain('aria-valuenow="100"');
    expect(html).toContain('aria-valuetext="100%"');
    expect(html).toContain('aria-valuenow="0"');
    expect(html).toContain('aria-valuetext="0%"');
    expect(html).not.toContain("151%");
    expect(html).not.toContain("aria-live");
  });

  it("renders one uploading file in the singular", () => {
    const html = renderToStaticMarkup(
      field({ files: [baseRow({ name: "report.pdf" })] }),
    );
    expect(html).toContain("Uploading 1 file");
    expect(html).not.toContain("Uploading 1 files");
  });

  it("renders uploaded rows flat with truncated name, size, green check and filename-scoped remove", () => {
    const done = uploadedRow(
      baseRow({ key: "done", name: "report.pdf", sizeBytes: 1536 }),
      uploadedSummary(),
    );
    const html = renderToStaticMarkup(field({ files: [done] }));

    expect(done.loadedBytes).toBe(1536);
    expect(done.reason).toBeUndefined();
    expect(html).toContain("report.pdf");
    expect(html).toContain("1.5 KB");
    expect(html).toContain("min-w-0");
    expect(html).toContain("truncate");
    expect(html).not.toContain("break-all");
    expect(html).not.toContain("rounded-lg border");
    expect(html).toContain(`✓ ${ATTACHMENT_UPLOADED_LABEL}`);
    expect(html).toContain("text-success");
    expect(html).toContain(`aria-label="Remove report.pdf"`);
    expect(html).toContain(`>${ATTACHMENT_REMOVE_LABEL}<`);
    expect(html).not.toContain("Try again");
    expect(html).not.toContain('aria-label="Uploading report.pdf"');
  });

  it("maps deterministic rejections to Remove only, clears the server id and never retries", () => {
    const previous = baseRow({
      status: "uploaded",
      attachmentId: "11111111-1111-4111-8111-111111111111",
      retryable: true,
      busy: true,
    });
    const cases = [
      "type",
      "size",
      "too-many",
      "total-size",
      "quota",
      "signature",
    ] as const;

    for (const reason of cases) {
      const row = rejectedRow(t, previous, reason);
      expect(row.status).toBe("rejected");
      expect(row.attachmentId).toBeUndefined();
      expect(row.retryable).toBe(false);
      expect(row.busy).toBe(false);
      expect(row.reason).toBe(reason);
      expect(row.loadedBytes).toBe(0);
      expect(row.notice).toBe(attachmentRejectionNotice(reason));

      const html = renderToStaticMarkup(field({ files: [row] }));
      expect(html).toContain(
        attachmentRejectionLine(reason, row.name, row.sizeBytes).replaceAll(
          "'",
          "&#x27;",
        ),
      );
      if (reason === "size") {
        expect(html).toContain(ATTACHMENT_TOO_LARGE_TAG);
        expect(html).toContain("data-attachment-rejection");
      }
      expect(html).toContain(`aria-label="Remove report.pdf"`);
      expect(html).not.toContain("Try again");
      expect(html).not.toContain(ATTACHMENT_UPLOADED_LABEL);
      expect(hiddenAttachmentIds([row])).toEqual([]);
    }
  });

  it("renders transient failures with Remove and Try again and keeps the pending id for cleanup", () => {
    const failed = transientFailureRow(
      t,
      baseRow({ key: "failed", name: "report.pdf" }),
      "22222222-2222-4222-8222-222222222222",
    );

    expect(failed.status).toBe("rejected");
    expect(failed.retryable).toBe(true);
    expect(failed.reason).toBeUndefined();
    expect(failed.loadedBytes).toBe(0);
    expect(failed.notice).toBe(ATTACHMENT_UPLOAD_FAILED_COPY);
    expect(failed.attachmentId).toBe("22222222-2222-4222-8222-222222222222");
    expect(hiddenAttachmentIds([failed])).toEqual([]);

    const html = renderToStaticMarkup(field({ files: [failed] }));
    expect(html).toContain(ATTACHMENT_UPLOAD_FAILED_COPY);
    expect(html).toContain(`aria-label="Remove report.pdf"`);
    expect(html).toContain(`aria-label="Try again report.pdf"`);
    expect(html).toContain(`>${ATTACHMENT_RETRY_LABEL}<`);
    expect(html).not.toContain(ATTACHMENT_UPLOADED_LABEL);
  });

  it("keeps the prior status and shows the remove notice when removal fails", () => {
    const uploaded = uploadedRow(
      baseRow({ key: "done", name: "report.pdf" }),
      uploadedSummary(),
    );
    const failed = removeFailedRow(t, { ...uploaded, busy: true });

    expect(failed.status).toBe("uploaded");
    expect(failed.attachmentId).toBe("11111111-1111-4111-8111-111111111111");
    expect(failed.busy).toBe(false);
    expect(failed.notice).toBe(ATTACHMENT_REMOVE_FAILED_COPY);

    const html = renderToStaticMarkup(field({ files: [failed] }));
    expect(html).toContain(ATTACHMENT_UPLOADED_LABEL);
    expect(html).toContain(ATTACHMENT_REMOVE_FAILED_COPY);
    expect(html).toContain(`aria-label="Remove report.pdf"`);
  });

  it("turns a failed remove of an uploading row into a retryable failure", () => {
    const uploading = baseRow({
      key: "in-flight",
      name: "report.pdf",
      attachmentId: "22222222-2222-4222-8222-222222222222",
      busy: true,
    });
    const failed = removeFailedUploadingRow(t, uploading);

    expect(failed.status).toBe("rejected");
    expect(failed.progress).toBe(0);
    expect(failed.loadedBytes).toBe(0);
    expect(failed.reason).toBeUndefined();
    expect(failed.retryable).toBe(true);
    expect(failed.busy).toBe(false);
    expect(failed.notice).toBe(ATTACHMENT_REMOVE_FAILED_COPY);
    expect(failed.attachmentId).toBe("22222222-2222-4222-8222-222222222222");

    const html = renderToStaticMarkup(field({ files: [failed] }));
    expect(html).toContain(ATTACHMENT_REMOVE_FAILED_COPY);
    expect(html).toContain(`aria-label="Remove report.pdf"`);
    expect(html).toContain(`aria-label="Try again report.pdf"`);
    expect(html).not.toContain(ATTACHMENT_UPLOADED_LABEL);
    expect(html).not.toContain(`aria-label="Uploading report.pdf"`);

    const summary = attachmentDraftSummary([failed]);
    expect(summary.uploading).toBe(false);
    expect(summary.uploadingCount).toBe(0);
    expect(summary.hiddenIds).toEqual([]);
    expect(serverAttachmentIds([failed])).toEqual([]);
  });

  it("maps an upload action rejection without a pending id to a retryable failure", () => {
    const failed = transientFailureRow(
      t,
      baseRow({ key: "no-id", name: "report.pdf" }),
    );

    expect(failed.status).toBe("rejected");
    expect(failed.retryable).toBe(true);
    expect(failed.busy).toBe(false);
    expect(failed.notice).toBe(ATTACHMENT_UPLOAD_FAILED_COPY);
    expect(failed.attachmentId).toBeUndefined();
    expect(attachmentDraftSummary([failed]).uploading).toBe(false);

    const html = renderToStaticMarkup(field({ files: [failed] }));
    expect(html).toContain(ATTACHMENT_UPLOAD_FAILED_COPY);
    expect(html).toContain(`aria-label="Remove report.pdf"`);
    expect(html).toContain(`aria-label="Try again report.pdf"`);
    expect(html).not.toContain(ATTACHMENT_UPLOADED_LABEL);
  });

  it("disables row actions while busy and the whole field while disabled", () => {
    const busyRow = {
      ...transientFailureRow(t, baseRow({ name: "report.pdf" })),
      busy: true,
    };
    const busy = renderToStaticMarkup(field({ files: [busyRow] }));
    const busyRemove =
      /<button[^>]*aria-label="Remove report\.pdf"[^>]*>/.exec(busy)?.[0] ?? "";
    const busyRetry =
      /<button[^>]*aria-label="Try again report\.pdf"[^>]*>/.exec(busy)?.[0] ??
      "";
    expect(busyRemove).toContain('disabled=""');
    expect(busyRetry).toContain('disabled=""');

    const disabled = renderToStaticMarkup(
      field({ disabled: true, files: [baseRow({ name: "report.pdf" })] }),
    );
    expect(disabled).toMatch(/<input[^>]*disabled=""/);
    const disabledRemove =
      /<button[^>]*aria-label="Remove report\.pdf"[^>]*>/.exec(disabled)?.[0] ??
      "";
    expect(disabledRemove).toContain('disabled=""');
  });

  it("keeps ids unique when two P-10 attachment fields render together", () => {
    const html = renderToStaticMarkup(
      createElement(ReplyComposer, {
        attachmentFiles: {
          public: [baseRow({ key: "pub", name: "public.pdf", progress: 10 })],
          internal: [
            baseRow({ key: "int", name: "internal.pdf", progress: 20 }),
          ],
        },
      }),
    );

    expect(html).toContain('id="reply-attachments-public-input"');
    expect(html).toContain('id="reply-attachments-internal-input"');
    expect(html).toContain('for="reply-attachments-public-input"');
    expect(html).toContain('for="reply-attachments-internal-input"');
    const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
    expect(new Set(ids).size).toBe(ids.length);
    expect(html).toContain('aria-label="Uploading public.pdf"');
    expect(html).toContain('aria-label="Uploading internal.pdf"');
  });

  it("excludes rejected rows from count, total and hidden ids and does not block submit", () => {
    const uploaded = uploadedRow(
      baseRow({ key: "up", name: "keep.pdf", sizeBytes: 2000 }),
      uploadedSummary({ originalFilename: "keep.pdf", sizeBytes: 2000 }),
    );
    const rejected = rejectedRow(
      t,
      baseRow({ key: "bad", name: "bad.zip", sizeBytes: 9000 }),
      "type",
    );
    const uploading = baseRow({
      key: "in-flight",
      name: "wip.pdf",
      sizeBytes: 1000,
      attachmentId: "33333333-3333-4333-8333-333333333333",
      status: "uploading",
    });
    const rows = [uploaded, rejected, uploading];
    const summary = attachmentDraftSummary(rows);

    expect(summary.uploading).toBe(true);
    expect(summary.uploadingCount).toBe(1);
    expect(summary.hiddenIds).toEqual(["11111111-1111-4111-8111-111111111111"]);
    expect(serverAttachmentIds(rows)).toEqual([
      "11111111-1111-4111-8111-111111111111",
      "33333333-3333-4333-8333-333333333333",
    ]);
    expect(serverAttachmentIds(rows, "in-flight")).toEqual([
      "11111111-1111-4111-8111-111111111111",
    ]);
    expect(hiddenAttachmentIds(rows)).toEqual([
      "11111111-1111-4111-8111-111111111111",
    ]);
    expect(hiddenAttachmentIds([rejected, uploaded])).toEqual([
      "11111111-1111-4111-8111-111111111111",
    ]);
    expect(attachmentDraftSummary([rejected, uploaded]).uploading).toBe(false);
  });
});

describe("pruneDroppedAttachmentRows", () => {
  const droppedA = "11111111-1111-4111-8111-111111111111";
  const droppedB = "22222222-2222-4222-8222-222222222222";
  const freshId = "33333333-3333-4333-8333-333333333333";

  it("removes stale rows by id and keeps fresh and new rows", () => {
    const staleUploaded = uploadedRow(
      baseRow({ key: "a", name: "dropped-a.txt" }),
      uploadedSummary({ id: droppedA, originalFilename: "dropped-a.txt" }),
    );
    const staleFailed = transientFailureRow(
      t,
      baseRow({ key: "b", name: "dropped-b.txt" }),
      droppedB,
    );
    const fresh = uploadedRow(
      baseRow({ key: "fresh", name: "fresh.txt" }),
      uploadedSummary({ id: freshId, originalFilename: "fresh.txt" }),
    );
    const current = baseRow({ key: "current", name: "new.txt" });

    const result = pruneDroppedAttachmentRows(
      [staleUploaded, staleFailed, fresh, current],
      [droppedA, droppedB],
    );

    expect(result.rows.map((row) => row.key)).toEqual(["fresh", "current"]);
    expect(result.removedKeys).toEqual(["a", "b"]);
    // The hidden ids the next send submits never carry the dropped rows.
    expect(hiddenAttachmentIds(result.rows)).toEqual([freshId]);
    expect(serverAttachmentIds(result.rows)).toEqual([freshId]);
  });

  it("returns a copy unchanged when nothing was dropped", () => {
    const rows = [baseRow({ key: "a" })];
    const result = pruneDroppedAttachmentRows(rows, []);
    expect(result.rows).toEqual(rows);
    expect(result.rows).not.toBe(rows);
    expect(result.removedKeys).toEqual([]);
  });

  it("renders a draft-level dropped notice as a visible polite status", () => {
    const notice = attachmentDroppedNotice(2);
    const html = renderToStaticMarkup(field({ draftNotice: notice }));

    expect(html).toContain(notice);
    expect(html).toContain("data-attachment-draft-notice");
    expect(html).toContain('role="status"');
    expect(html).toContain("text-error");
    expect(renderToStaticMarkup(field())).not.toContain(
      "data-attachment-draft-notice",
    );
  });
});

describe("AttachmentField variants", () => {
  it("renders the P-12 dropzone empty with label, limits+types, glyph, hint and Choose files pill", () => {
    const html = renderToStaticMarkup(
      field({ variant: "dropzone", showLimits: true }),
    );

    expect(html).toContain('data-variant="dropzone"');
    expect(html).toContain(ATTACHMENT_DROPZONE_LABEL);
    expect(html).toContain(ATTACHMENT_LIMITS_WITH_TYPES_COPY);
    expect(html).toContain("data-attachment-dropzone");
    expect(html).toContain("border-dashed");
    expect(html).toContain("border-control");
    expect(html).toContain("<svg");
    expect(html).toContain(ATTACHMENT_DROPZONE_HINT);
    expect(html).toContain(ATTACHMENT_CHOOSE_FILES_LABEL);
    expect(html).toContain('for="field-input"');
    expect(html).toContain('aria-label="Choose files"');

    const unlabelled = renderToStaticMarkup(
      field({ variant: "dropzone", label: null }),
    );
    expect(unlabelled).not.toContain(ATTACHMENT_DROPZONE_LABEL);
  });

  it("keeps the dropzone for files, turns it error-pink for a size rejection, and hides it while uploading", () => {
    const tooLarge = rejectedRow(
      t,
      baseRow({
        key: "big",
        name: "contract-scan.pdf",
        sizeBytes: 14 * 1024 * 1024,
      }),
      "size",
    );
    const filesHtml = renderToStaticMarkup(
      field({ variant: "dropzone", files: [tooLarge] }),
    );
    expect(filesHtml).toContain("data-attachment-dropzone");
    expect(filesHtml).toContain("border-error");
    expect(filesHtml).toContain(
      "contract-scan.pdf is 14 MB. Each file must be 10 MB or less.",
    );
    expect(filesHtml).toContain(ATTACHMENT_TOO_LARGE_TAG);
    expect(filesHtml.indexOf("data-attachment-rejection")).toBeLessThan(
      filesHtml.indexOf("data-attachment-file"),
    );

    const uploadingHtml = renderToStaticMarkup(
      field({
        variant: "dropzone",
        files: [
          baseRow({
            key: "wip",
            name: "contract-scan.pdf",
            sizeBytes: 10 * 1024 * 1024,
            loadedBytes: Math.round(5.95 * 1024 * 1024),
            progress: 60,
          }),
        ],
      }),
    );
    expect(uploadingHtml).not.toContain("data-attachment-dropzone");
    // The uploading summary is the visible focus target while the dropzone
    // is unmounted, so focus never lands on the sr-only input invisibly.
    const summaryTag =
      /<p[^>]*data-attachment-summary[^>]*>/.exec(uploadingHtml)?.[0] ?? "";
    expect(summaryTag).toContain('tabindex="-1"');
    expect(summaryTag).toContain("focus:outline-2");
    expect(uploadingHtml).toContain("Uploading 1 file");
    expect(uploadingHtml).toContain("60%");
    expect(uploadingHtml).toContain(
      formatUploadProgress(Math.round(5.95 * 1024 * 1024), 10 * 1024 * 1024),
    );
    expect(uploadingHtml).toContain("text-end");
    // Quiet Remove stays during upload so abort-on-remove remains reachable.
    expect(uploadingHtml).toContain('aria-label="Remove contract-scan.pdf"');
  });

  it("does not leave an invisible tabbable file input when the dropzone is hidden during upload", () => {
    const html = renderToStaticMarkup(
      field({
        variant: "dropzone",
        files: [baseRow({ key: "wip", status: "uploading", progress: 30 })],
      }),
    );

    expect(html).not.toContain("data-attachment-dropzone");
    const inputTag = /<input[^>]*type="file"[^>]*>/.exec(html)?.[0] ?? "";
    // No visible dropzone label/carrier is rendered while uploading, so the
    // sr-only input must not be a keyboard focus target.
    expect(inputTag).toContain("disabled");
  });

  it("defers focus after Remove until the removal renders, then falls back dropzone input, summary, composer input", () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      frames.push(callback);
      return frames.length;
    });
    try {
      const runScenario = (options: {
        variant: "dropzone" | "composer";
        afterDropzone: boolean;
        afterSummary: boolean;
      }) => {
        const summary = { focus: vi.fn() };
        const input = { focus: vi.fn() };
        const postRemoval = {
          dropzone: false,
          summary: true as boolean,
        };
        const fieldElement = {
          querySelector(selector: string) {
            if (selector.includes("data-attachment-dropzone")) {
              return postRemoval.dropzone ? {} : null;
            }
            if (selector.includes("data-attachment-summary")) {
              return postRemoval.summary ? summary : null;
            }
            if (selector.includes('input[type="file"]')) {
              return input;
            }
            return null;
          },
        };
        const onRemove = vi.fn();
        const tree = AttachmentField({
          idPrefix: "field",
          variant: options.variant,
          files: [baseRow({ name: "report.pdf", progress: 10 })],
          onRemove,
        });
        const removeButton = allElements(tree).find(
          (element) =>
            (element.props as Record<string, unknown>)["aria-label"] ===
            "Remove report.pdf",
        );
        const onClick = (
          removeButton?.props as Record<string, unknown> | undefined
        )?.onClick as ((event: unknown) => void) | undefined;
        expect(onClick).toBeDefined();

        onClick?.({
          currentTarget: { closest: () => fieldElement },
        });
        expect(onRemove).toHaveBeenCalledWith("row-1");
        // No synchronous focus: the removal render has not happened yet.
        expect(summary.focus).not.toHaveBeenCalled();
        expect(input.focus).not.toHaveBeenCalled();

        postRemoval.dropzone = options.afterDropzone;
        postRemoval.summary = options.afterSummary;
        for (const frame of frames.splice(0)) frame(0);

        return { summary, input };
      };

      // Sole uploading row on P-12: the dropzone remounts and the summary
      // unmounts, so focus lands on the dropzone's input, not <body>.
      const dropzone = runScenario({
        variant: "dropzone",
        afterDropzone: true,
        afterSummary: false,
      });
      expect(dropzone.input.focus).toHaveBeenCalledTimes(1);
      expect(dropzone.summary.focus).not.toHaveBeenCalled();

      // Other rows still uploading: the summary persists as focus target.
      const remaining = runScenario({
        variant: "dropzone",
        afterDropzone: false,
        afterSummary: true,
      });
      expect(remaining.summary.focus).toHaveBeenCalledTimes(1);
      expect(remaining.input.focus).not.toHaveBeenCalled();

      // Sole uploading composer row: no dropzone, summary gone, so the
      // composer trigger's input takes focus via its peer ring.
      const composer = runScenario({
        variant: "composer",
        afterDropzone: false,
        afterSummary: false,
      });
      expect(composer.input.focus).toHaveBeenCalledTimes(1);
      expect(composer.summary.focus).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("waits for a server-backed Remove promise to settle before deciding focus, on resolve and on reject", async () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      frames.push(callback);
      return frames.length;
    });
    try {
      const runAsyncScenario = async (options: {
        variant: "dropzone" | "composer";
        settle: "resolve" | "reject";
        afterDropzone: boolean;
        afterSummary: boolean;
      }) => {
        const summary = { focus: vi.fn() };
        const input = { focus: vi.fn() };
        const postRemoval = {
          dropzone: false,
          summary: true as boolean,
        };
        const fieldElement = {
          querySelector(selector: string) {
            if (selector.includes("data-attachment-dropzone")) {
              return postRemoval.dropzone ? {} : null;
            }
            if (selector.includes("data-attachment-summary")) {
              return postRemoval.summary ? summary : null;
            }
            if (selector.includes('input[type="file"]')) {
              return input;
            }
            return null;
          },
        };
        let resolveRemove: () => void = () => {};
        let rejectRemove: (error: Error) => void = () => {};
        const removal = new Promise<void>((resolve, reject) => {
          resolveRemove = resolve;
          rejectRemove = reject;
        });
        const onRemove = vi.fn(() => removal);
        const tree = AttachmentField({
          idPrefix: "field",
          variant: options.variant,
          files: [baseRow({ name: "report.pdf", progress: 10 })],
          onRemove,
        });
        const removeButton = allElements(tree).find(
          (element) =>
            (element.props as Record<string, unknown>)["aria-label"] ===
            "Remove report.pdf",
        );
        const onClick = (
          removeButton?.props as Record<string, unknown> | undefined
        )?.onClick as ((event: unknown) => void) | undefined;
        expect(onClick).toBeDefined();

        onClick?.({
          currentTarget: { closest: () => fieldElement },
        });
        expect(onRemove).toHaveBeenCalledWith("row-1");
        // The server removal is still in flight: deciding on the next frame
        // would focus the summary that unmounts when the removal lands.
        expect(frames).toHaveLength(0);
        expect(summary.focus).not.toHaveBeenCalled();
        expect(input.focus).not.toHaveBeenCalled();

        // The settled render is the tree the decision must read.
        postRemoval.dropzone = options.afterDropzone;
        postRemoval.summary = options.afterSummary;
        if (options.settle === "resolve") {
          resolveRemove();
        } else {
          rejectRemove(new Error("remove failed"));
        }
        await Promise.resolve();
        await Promise.resolve();
        expect(frames).toHaveLength(1);
        for (const frame of frames.splice(0)) frame(0);

        return { summary, input };
      };

      // Sole uploading row removed server-side on P-12: settle, then the
      // remounted dropzone input takes focus instead of the dead summary.
      const dropzone = await runAsyncScenario({
        variant: "dropzone",
        settle: "resolve",
        afterDropzone: true,
        afterSummary: false,
      });
      expect(dropzone.input.focus).toHaveBeenCalledTimes(1);
      expect(dropzone.summary.focus).not.toHaveBeenCalled();

      // Other rows still uploading after the settle: summary stays target.
      const remaining = await runAsyncScenario({
        variant: "dropzone",
        settle: "resolve",
        afterDropzone: false,
        afterSummary: true,
      });
      expect(remaining.summary.focus).toHaveBeenCalledTimes(1);
      expect(remaining.input.focus).not.toHaveBeenCalled();

      // A failed server removal turns the row rejected and unmounts the
      // summary; the composer trigger input takes focus on settle too.
      const composer = await runAsyncScenario({
        variant: "composer",
        settle: "reject",
        afterDropzone: false,
        afterSummary: false,
      });
      expect(composer.input.focus).toHaveBeenCalledTimes(1);
      expect(composer.summary.focus).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("renders quiet composer triggers with surface labels and keeps the trigger while uploading", () => {
    for (const label of [
      attachmentAttachFileLabel(t),
      attachmentAddAttachmentLabel(t),
    ]) {
      const html = renderToStaticMarkup(
        field({ variant: "composer", addLabel: label, showLimits: true }),
      );
      expect(html).toContain('data-variant="composer"');
      expect(html).toContain(label);
      expect(html).toContain('for="field-input"');
      expect(html).toContain(ATTACHMENT_LIMITS_COPY);
      expect(html).not.toContain(ATTACHMENT_TYPES_COPY);
      expect(html).not.toContain("data-attachment-dropzone");
    }

    const uploading = renderToStaticMarkup(
      field({
        variant: "composer",
        addLabel: attachmentAttachFileLabel(t),
        files: [baseRow({ name: "report.pdf", progress: 10 })],
      }),
    );
    expect(uploading).toContain(attachmentAttachFileLabel(t));
    expect(uploading).toContain("Uploading 1 file");
  });

  it("defaults to the legacy composer trigger for existing consumers", () => {
    const html = renderToStaticMarkup(field());
    expect(html).toContain('data-variant="composer"');
    expect(html).toContain(ATTACHMENT_ADD_LABEL);
  });
});

describe("held submit helpers", () => {
  it("associates the P-11 send button with the held helper while uploading", () => {
    const html = renderToStaticMarkup(
      createElement(RequestComposer, { held: true, heldByUploads: true }),
    );
    const send =
      /<button[^>]*type="submit"[^>]*>[\s\S]*?<\/button>/.exec(html)?.[0] ?? "";

    expect(send).toContain('aria-describedby="request-held-helper"');
    expect(html).toContain('id="request-held-helper"');
    expect(html).toContain(ATTACHMENT_HELD_HELPER);
  });

  it("associates the P-10 send button with the held helper while uploading", () => {
    const html = renderToStaticMarkup(
      createElement(ReplyComposer, { held: true, heldByUploads: true }),
    );
    const send =
      /<button[^>]*type="submit"[^>]*>[\s\S]*?<\/button>/.exec(html)?.[0] ?? "";

    expect(send).toContain('aria-describedby="reply-held-helper"');
    expect(html).toContain('id="reply-held-helper"');
    expect(html).toContain(ATTACHMENT_HELD_HELPER);
  });
});

describe("AttachmentRow", () => {
  const attachment: AttachmentSummary = {
    id: "11111111-1111-4111-8111-111111111111",
    originalFilename: "quarterly report.pdf",
    contentType: "application/pdf",
    sizeBytes: 1536,
  };

  it("renders a download link with formatted size, aria-label and no storage path", () => {
    const withSecret = {
      ...attachment,
      storagePath: "attachments/secret/path.pdf",
      storage_path: "secret/path.pdf",
    } as AttachmentSummary;
    const html = renderToStaticMarkup(
      createElement(AttachmentRow, { attachment: withSecret }),
    );

    expect(html).toContain(`href="${attachmentDownloadHref(attachment.id)}"`);
    expect(html).toContain(
      'href="/api/attachments/11111111-1111-4111-8111-111111111111/download"',
    );
    expect(html).toContain('aria-label="Download quarterly report.pdf 1.5 KB"');
    expect(html).toContain("quarterly report.pdf");
    expect(html).toContain("1.5 KB");
    expect(html).toContain(">1.5 KB</span>");
    expect(html).not.toContain(">(1.5 KB)</span>");
    // An explicit whitespace text node separates name and size in the
    // visible text, so axe's tokenised visible text matches the
    // `Download {name} {size}` accessible name (no merged `pdf1` token).
    expect(html).toMatch(
      /quarterly report\.pdf<\/span> <span[^>]*>1\.5 KB<\/span>/,
    );
    expect(html).toContain("truncate");
    expect(html).not.toContain("break-all");
    expect(html).not.toContain("rounded-lg border");
    expect(html).toContain("<svg");
    expect(html).not.toContain("secret/path.pdf");
    expect(html).not.toContain("storagePath");
    expect(html).not.toContain("storage_path");
    expect(html).not.toContain("/storage/");
  });
});

describe("message attachment rows", () => {
  const attachment: AttachmentSummary = {
    id: "11111111-1111-4111-8111-111111111111",
    originalFilename: "reply.pdf",
    contentType: "application/pdf",
    sizeBytes: 512,
  };

  it("renders attachments below the body on public and internal entries", () => {
    for (const visibility of ["public", "internal"] as const) {
      const html = renderToStaticMarkup(
        createElement(MessageEntry, {
          message: {
            id: "22222222-2222-4222-8222-222222222222",
            body: "Body text",
            createdAt: "2026-12-05T10:00:00.000Z",
            visibility,
            author: { displayName: "Ada Agent", isDeleted: false },
            attachments: [attachment],
          },
        }),
      );

      expect(html).toContain('aria-label="Download reply.pdf 512 B"');
      expect(html).toContain(
        'href="/api/attachments/11111111-1111-4111-8111-111111111111/download"',
      );
      expect(html.indexOf("Body text")).toBeLessThan(
        html.indexOf("Download reply.pdf 512 B"),
      );
      if (visibility === "internal") {
        expect(html).toContain("Only staff can see this");
      } else {
        expect(html).not.toContain("Only staff can see this");
      }
    }
  });
});
