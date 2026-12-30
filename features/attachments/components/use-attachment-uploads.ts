"use client";

import { useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { useLocale, useTranslations } from "next-intl";
import { getRealBrowserSupabaseClient } from "@/lib/auth/browser";
import { getSupabasePublishableKey, getSupabaseUrl } from "@/lib/auth/env";
import { bidiIsolatorsFor } from "@/lib/i18n/bidi";
import { isRtlLocale } from "@/lib/i18n/locale";
import {
  removeAttachmentUploadAction,
  requestAttachmentUploadAction,
  verifyAttachmentUploadAction,
} from "@/features/attachments/actions";
import {
  validateAttachmentBatch,
  validateAttachmentFile,
} from "@/features/attachments/domain/validation";
import {
  ATTACHMENT_EXTENSION_CONTENT_TYPES,
  type AttachmentRemoveActionResult,
  type AttachmentUploadActionResult,
  type AttachmentUploadTarget,
  type AttachmentVerifyActionResult,
} from "@/features/attachments/schemas";
import {
  attachmentDroppedNotice,
  attachmentRejectionNotice,
  attachmentUploadedAnnouncement,
  clampProgress,
  type AttachmentFailureReason,
} from "./attachment-copy";
import {
  attachmentDraftSummary,
  pruneDroppedAttachmentRows,
  rejectedRow,
  rejectedRowWithNotice,
  removeFailedRow,
  removeFailedUploadingRow,
  serverAttachmentIds,
  transientFailureRow,
  uploadedRow,
  type AttachmentFileState,
} from "./attachment-state";

export type AttachmentDraftRow = AttachmentFileState & {
  file: File;
  contentType: string;
};

type UseAttachmentUploadsOptions = {
  orgSlug: string;
  onAnnounce?: (message: string) => void;
};

type SessionInfo = {
  accessToken: string;
  apikey: string;
};

function resolveContentType(file: File): string {
  const declared = file.type.split(";")[0]?.trim().toLowerCase() ?? "";
  if (declared) {
    return declared;
  }
  const match = /\.([a-z0-9]+)$/i.exec(file.name.trim());
  if (!match) {
    return "";
  }
  return (
    (ATTACHMENT_EXTENSION_CONTENT_TYPES as Record<string, string>)[
      `.${match[1].toLowerCase()}`
    ] ?? ""
  );
}

function newRowKey(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `attachment-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    (error as { name?: unknown }).name === "AbortError"
  );
}

export function useAttachmentUploads({
  orgSlug,
  onAnnounce,
}: UseAttachmentUploadsOptions) {
  const t = useTranslations();
  const isolate = bidiIsolatorsFor(isRtlLocale(useLocale())).ltr;
  const [files, setFiles] = useState<AttachmentDraftRow[]>([]);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [draftNotice, setDraftNotice] = useState<string | null>(null);
  const filesRef = useRef<AttachmentDraftRow[]>([]);
  const clientRef = useRef<SupabaseClient | null>(null);
  const xhrRef = useRef(new Map<string, XMLHttpRequest>());
  const busyOpsRef = useRef(new Set<string>());
  const mountedRef = useRef(true);
  const announceRef = useRef(onAnnounce);

  useEffect(() => {
    announceRef.current = onAnnounce;
  }, [onAnnounce]);

  useEffect(() => {
    mountedRef.current = true;
    const xhrs = xhrRef.current;
    return () => {
      mountedRef.current = false;
      for (const xhr of xhrs.values()) {
        abortXhr(xhr);
      }
      xhrs.clear();
    };
  }, []);

  function announce(message: string) {
    if (message) {
      announceRef.current?.(message);
    }
  }

  function commit(next: AttachmentDraftRow[]) {
    filesRef.current = next;
    if (mountedRef.current) {
      setFiles(next);
    }
  }

  function updateFiles(
    updater: (current: AttachmentDraftRow[]) => AttachmentDraftRow[],
  ) {
    commit(updater(filesRef.current));
  }

  function getRow(key: string): AttachmentDraftRow | undefined {
    return filesRef.current.find((row) => row.key === key);
  }

  function patchRow(key: string, patch: Partial<AttachmentDraftRow>) {
    updateFiles((current) =>
      current.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    );
  }

  function updateDraftNotice(notice: string | null) {
    if (mountedRef.current) {
      setDraftNotice(notice);
    }
  }

  function pruneDropped(droppedIds: readonly string[]) {
    if (droppedIds.length === 0) {
      return;
    }
    const { rows, removedKeys } = pruneDroppedAttachmentRows(
      filesRef.current,
      droppedIds,
    );
    for (const key of removedKeys) {
      abortRow(key);
      busyOpsRef.current.delete(key);
    }
    if (removedKeys.length > 0) {
      commit(rows);
    }
  }

  function abortXhr(xhr: XMLHttpRequest) {
    try {
      xhr.abort();
    } catch {
      // The request already finished.
    }
  }

  function abortRow(key: string) {
    const xhr = xhrRef.current.get(key);
    if (xhr) {
      xhrRef.current.delete(key);
      abortXhr(xhr);
    }
  }

  function abortAll() {
    for (const xhr of xhrRef.current.values()) {
      abortXhr(xhr);
    }
    xhrRef.current.clear();
  }

  function triggerSessionExpired() {
    if (mountedRef.current) {
      setSessionExpired(true);
    }
  }

  function handleSessionExpiredForRow(key: string) {
    abortRow(key);
    updateFiles((current) => current.filter((row) => row.key !== key));
    triggerSessionExpired();
  }

  async function removeServerAttachment(
    attachmentId: string,
  ): Promise<AttachmentRemoveActionResult> {
    try {
      return await removeAttachmentUploadAction({ orgSlug, attachmentId });
    } catch {
      return {
        status: "error",
        code: "failed",
        notice: t("Attachments.Errors.removeFailed"),
      };
    }
  }

  function cleanupServerAttachment(attachmentId: string) {
    void removeServerAttachment(attachmentId);
  }

  function markTransientFailure(key: string, attachmentId?: string) {
    const row = getRow(key);
    if (!row) return;
    patchRow(key, transientFailureRow(t, row, attachmentId));
    announce(t("Attachments.Errors.uploadFailed"));
  }

  function getClient(): SupabaseClient {
    if (!clientRef.current) {
      clientRef.current = getRealBrowserSupabaseClient();
    }
    return clientRef.current;
  }

  async function readSession(): Promise<SessionInfo | null> {
    try {
      const client = getClient();
      const { data, error } = await client.auth.getSession();
      const accessToken = data.session?.access_token;
      if (error || !accessToken) {
        return null;
      }
      return {
        accessToken,
        apikey: getSupabasePublishableKey(),
      };
    } catch {
      return null;
    }
  }

  function uploadBytes(
    key: string,
    target: AttachmentUploadTarget,
    file: File,
    contentType: string,
    session: SessionInfo,
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhrRef.current.set(key, xhr);

      const formData = new FormData();
      formData.append("cacheControl", "3600");
      const typedFile =
        file.type === contentType
          ? file
          : new File([file], file.name, { type: contentType });
      formData.append("", typedFile, file.name);

      const baseUrl = getSupabaseUrl().replace(/\/+$/, "");
      xhr.open(
        "POST",
        `${baseUrl}/storage/v1/object/${encodeURIComponent(target.bucket)}/${encodeURIComponent(target.path)}`,
      );
      xhr.setRequestHeader("x-upsert", "false");
      xhr.setRequestHeader("apikey", session.apikey);
      xhr.setRequestHeader("Authorization", `Bearer ${session.accessToken}`);

      const finish = () => {
        if (xhrRef.current.get(key) === xhr) {
          xhrRef.current.delete(key);
        }
      };

      xhr.upload.onprogress = (event) => {
        if (!getRow(key)) return;
        const loaded = typeof event.loaded === "number" ? event.loaded : 0;
        const total = file.size > 0 ? file.size : 1;
        const progress = clampProgress((loaded / total) * 100);
        updateFiles((current) =>
          current.map((row) =>
            row.key === key && row.status === "uploading"
              ? { ...row, progress, loadedBytes: loaded }
              : row,
          ),
        );
      };

      xhr.onload = () => {
        finish();
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve();
        } else {
          reject(new Error(`Upload failed with status ${xhr.status}`));
        }
      };
      xhr.onerror = () => {
        finish();
        reject(new Error("Upload failed"));
      };
      xhr.onabort = () => {
        finish();
        const error = new Error("Upload aborted");
        error.name = "AbortError";
        reject(error);
      };

      xhr.send(formData);
    });
  }

  function failUploadError(
    key: string,
    result:
      | Extract<AttachmentUploadActionResult, { status: "error" }>
      | Extract<AttachmentVerifyActionResult, { status: "error" }>,
  ) {
    const row = getRow(key);
    if (!row) return;
    if (result.code === "unauthenticated") {
      handleSessionExpiredForRow(key);
      return;
    }
    const reason: AttachmentFailureReason | undefined =
      result.code === "quota"
        ? "quota"
        : result.code === "rejected"
          ? result.reason
          : undefined;
    if (reason) {
      const notice = attachmentRejectionNotice(t, reason);
      patchRow(key, rejectedRow(t, row, reason));
      announce(notice);
      return;
    }
    if (result.code === "rejected") {
      const notice = result.notice || t("Attachments.Errors.uploadFailed");
      patchRow(key, rejectedRowWithNotice(row, notice));
      announce(notice);
      return;
    }
    markTransientFailure(key);
  }

  async function runUpload(key: string) {
    const initial = getRow(key);
    if (!initial) return;

    const session = await readSession();
    if (!session) {
      handleSessionExpiredForRow(key);
      return;
    }
    if (!getRow(key)) return;

    const existingAttachmentIds = serverAttachmentIds(filesRef.current, key);
    let intent: AttachmentUploadActionResult;
    try {
      intent = await requestAttachmentUploadAction({
        orgSlug,
        file: {
          originalFilename: initial.name,
          contentType: initial.contentType,
          sizeBytes: initial.sizeBytes,
          existingAttachmentIds,
        },
      });
    } catch {
      const row = getRow(key);
      if (!row || row.busy) return;
      markTransientFailure(key);
      return;
    }

    const rowAfterIntent = getRow(key);
    if (!rowAfterIntent || rowAfterIntent.busy) {
      if (intent.status === "upload") {
        cleanupServerAttachment(intent.attachmentId);
      }
      return;
    }
    if (intent.status === "error") {
      failUploadError(key, intent);
      return;
    }

    // The server dropped ids it can no longer accept (expired drafts). Prune
    // their rows before patching this one so hidden ids never carry them into
    // the next send, and tell the user what disappeared.
    pruneDropped(intent.droppedAttachmentIds);
    if (intent.droppedAttachmentIds.length > 0) {
      updateDraftNotice(
        attachmentDroppedNotice(t, intent.droppedAttachmentIds.length),
      );
    }

    patchRow(key, { attachmentId: intent.attachmentId });
    try {
      await uploadBytes(
        key,
        intent.upload,
        initial.file,
        initial.contentType,
        session,
      );
    } catch (error) {
      if (isAbortError(error)) return;
      const row = getRow(key);
      if (!row || row.busy) return;
      markTransientFailure(key, intent.attachmentId);
      return;
    }

    const afterUpload = getRow(key);
    if (!afterUpload) return;
    patchRow(key, { progress: 100, loadedBytes: afterUpload.sizeBytes });

    let verified: AttachmentVerifyActionResult;
    try {
      verified = await verifyAttachmentUploadAction({
        orgSlug,
        attachmentId: intent.attachmentId,
      });
    } catch {
      const row = getRow(key);
      if (!row || row.busy) return;
      markTransientFailure(key, intent.attachmentId);
      return;
    }
    const rowAfterVerify = getRow(key);
    if (!rowAfterVerify) {
      if (verified.status === "uploaded") {
        cleanupServerAttachment(verified.attachment.id);
      }
      return;
    }
    // A removal already owns this row; let its outcome decide the final state.
    if (rowAfterVerify.busy) return;
    if (verified.status === "uploaded") {
      patchRow(key, uploadedRow(rowAfterVerify, verified.attachment));
      announce(
        attachmentUploadedAnnouncement(
          t,
          verified.attachment.originalFilename,
          isolate,
        ),
      );
      return;
    }
    failUploadError(key, verified);
  }

  function addFiles(selected: File[]) {
    if (selected.length === 0) return;
    // Re-adding is the response the drop notice asks for.
    updateDraftNotice(null);
    const working = [...filesRef.current];
    const existingSizes = working
      .filter((row) => row.status !== "rejected")
      .map((row) => ({ sizeBytes: row.sizeBytes }));
    const started: string[] = [];

    for (const file of selected) {
      const name = file.name;
      const contentType = resolveContentType(file);
      const sizeBytes = file.size;
      const key = newRowKey();
      const base: AttachmentDraftRow = {
        key,
        name,
        sizeBytes,
        status: "uploading",
        progress: 0,
        loadedBytes: 0,
        reason: undefined,
        retryable: false,
        busy: false,
        file,
        contentType,
      };

      const fileRejection = validateAttachmentFile({
        originalFilename: name,
        contentType,
        sizeBytes,
      });
      const rejection =
        fileRejection ?? validateAttachmentBatch(existingSizes, { sizeBytes });

      if (rejection) {
        const rejected = rejectedRow(t, base, rejection);
        working.push({ ...base, ...rejected, file, contentType });
        announce(attachmentRejectionNotice(t, rejection));
        continue;
      }

      working.push(base);
      existingSizes.push({ sizeBytes });
      started.push(key);
    }

    commit(working);
    for (const key of started) {
      void runUpload(key);
    }
  }

  async function remove(key: string) {
    if (busyOpsRef.current.has(key)) return;
    const row = getRow(key);
    if (!row) return;
    const wasUploading = row.status === "uploading";

    busyOpsRef.current.add(key);
    abortRow(key);
    patchRow(key, { busy: true });
    try {
      if (!row.attachmentId) {
        updateFiles((current) => current.filter((item) => item.key !== key));
        return;
      }

      const result = await removeServerAttachment(row.attachmentId);
      if (!getRow(key)) return;
      if (
        result.status === "removed" ||
        (result.status === "error" && result.code === "not-found")
      ) {
        updateFiles((current) => current.filter((item) => item.key !== key));
        return;
      }
      if (result.status === "error" && result.code === "conflict") {
        // A send already bound it: the server object must stay, and retrying
        // can never succeed. Drop the stale local row instead of looping.
        updateFiles((current) => current.filter((item) => item.key !== key));
        announce(result.notice);
        return;
      }
      if (result.status === "error" && result.code === "unauthenticated") {
        handleSessionExpiredForRow(key);
        return;
      }
      const current = getRow(key);
      if (!current) return;
      patchRow(
        key,
        wasUploading
          ? removeFailedUploadingRow(t, current)
          : removeFailedRow(t, current),
      );
      announce(t("Attachments.Errors.removeFailed"));
    } finally {
      busyOpsRef.current.delete(key);
    }
  }

  async function retry(key: string) {
    if (busyOpsRef.current.has(key)) return;
    const row = getRow(key);
    if (!row || !row.retryable) return;

    busyOpsRef.current.add(key);
    patchRow(key, { busy: true });
    try {
      if (row.attachmentId) {
        const result = await removeServerAttachment(row.attachmentId);
        if (!getRow(key)) return;
        if (result.status === "error") {
          if (result.code === "unauthenticated") {
            handleSessionExpiredForRow(key);
            return;
          }
          if (result.code === "conflict") {
            // The row is already bound to a sent message; re-uploading would
            // orphan the local row and never reach the server object.
            updateFiles((current) =>
              current.filter((item) => item.key !== key),
            );
            announce(result.notice);
            return;
          }
          if (result.code !== "not-found") {
            const current = getRow(key);
            if (!current) return;
            patchRow(key, removeFailedRow(t, current));
            announce(t("Attachments.Errors.removeFailed"));
            return;
          }
        }
      }
      if (!getRow(key)) return;
      patchRow(key, {
        status: "uploading",
        progress: 0,
        loadedBytes: 0,
        reason: undefined,
        notice: undefined,
        retryable: false,
        busy: false,
        attachmentId: undefined,
      });
      void runUpload(key);
    } finally {
      busyOpsRef.current.delete(key);
    }
  }

  function clearLocal() {
    abortAll();
    busyOpsRef.current.clear();
    updateDraftNotice(null);
    if (mountedRef.current) {
      setSessionExpired(false);
    }
    commit([]);
  }

  async function removeAllServerRows() {
    const rows = filesRef.current;
    for (const row of rows) {
      abortRow(row.key);
    }
    await Promise.all(
      rows.map(async (row) => {
        if (!row.attachmentId) return;
        // Best effort on cancel: the lazy reaper recovers the rest.
        const result = await removeServerAttachment(row.attachmentId);
        if (result.status === "error" && result.code === "unauthenticated") {
          triggerSessionExpired();
        }
      }),
    );
    commit([]);
  }

  const summary = attachmentDraftSummary(files);

  return {
    files,
    uploading: summary.uploading,
    uploadingCount: summary.uploadingCount,
    hiddenIds: summary.hiddenIds,
    sessionExpired,
    draftNotice,
    addFiles,
    remove,
    retry,
    abortAll,
    clearLocal,
    removeAllServerRows,
  };
}

export type AttachmentUploads = ReturnType<typeof useAttachmentUploads>;
