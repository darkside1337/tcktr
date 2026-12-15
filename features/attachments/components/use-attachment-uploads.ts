"use client";

import { useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createBrowserSupabaseClient } from "../../../lib/auth/browser";
import {
  getSupabasePublishableKey,
  getSupabaseUrl,
} from "../../../lib/auth/env";
import {
  removeAttachmentUploadAction,
  requestAttachmentUploadAction,
  verifyAttachmentUploadAction,
} from "../actions";
import {
  validateAttachmentBatch,
  validateAttachmentFile,
} from "../domain/validation";
import type { AttachmentRejectionReason } from "../../../lib/observability/errors";
import type {
  AttachmentRemoveActionResult,
  AttachmentUploadActionResult,
  AttachmentUploadTarget,
  AttachmentVerifyActionResult,
} from "../schemas";
import {
  ATTACHMENT_REMOVE_FAILED_COPY,
  ATTACHMENT_UPLOAD_FAILED_COPY,
  attachmentRejectionNotice,
  attachmentUploadedAnnouncement,
} from "./attachment-copy";
import {
  attachmentDraftSummary,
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

const EXTENSION_CONTENT_TYPE: Record<string, string> = {
  ".txt": "text/plain",
  ".csv": "text/csv",
  ".md": "text/markdown",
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
  return EXTENSION_CONTENT_TYPE[`.${match[1].toLowerCase()}`] ?? "";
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
  const [files, setFiles] = useState<AttachmentDraftRow[]>([]);
  const [sessionExpired, setSessionExpired] = useState(false);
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
        try {
          xhr.abort();
        } catch {
          // The request already finished.
        }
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

  function abortRow(key: string) {
    const xhr = xhrRef.current.get(key);
    if (xhr) {
      xhrRef.current.delete(key);
      try {
        xhr.abort();
      } catch {
        // The request already finished.
      }
    }
  }

  function abortAll() {
    for (const xhr of xhrRef.current.values()) {
      try {
        xhr.abort();
      } catch {
        // The request already finished.
      }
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

  function getClient(): SupabaseClient {
    if (!clientRef.current) {
      clientRef.current = createBrowserSupabaseClient();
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
        const progress = Math.max(
          0,
          Math.min(100, Math.round((loaded / total) * 100)),
        );
        updateFiles((current) =>
          current.map((row) =>
            row.key === key && row.status === "uploading"
              ? { ...row, progress }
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

  function failIntent(
    key: string,
    result: Extract<AttachmentUploadActionResult, { status: "error" }>,
  ) {
    const row = getRow(key);
    if (!row) return;
    if (result.code === "unauthenticated") {
      handleSessionExpiredForRow(key);
      return;
    }
    if (result.code === "rejected" || result.code === "quota") {
      const reason: AttachmentRejectionReason | "quota" | undefined =
        result.code === "quota" ? "quota" : result.reason;
      if (reason) {
        const notice = attachmentRejectionNotice(reason);
        patchRow(key, rejectedRow(row, reason));
        announce(notice);
      } else {
        const notice = result.notice || ATTACHMENT_UPLOAD_FAILED_COPY;
        patchRow(key, rejectedRowWithNotice(row, notice));
        announce(notice);
      }
      return;
    }
    patchRow(key, transientFailureRow(row));
    announce(ATTACHMENT_UPLOAD_FAILED_COPY);
  }

  function failVerify(
    key: string,
    result: Extract<AttachmentVerifyActionResult, { status: "error" }>,
  ) {
    const row = getRow(key);
    if (!row) return;
    if (result.code === "unauthenticated") {
      handleSessionExpiredForRow(key);
      return;
    }
    if (result.code === "rejected" && result.reason) {
      const notice = attachmentRejectionNotice(result.reason);
      patchRow(key, rejectedRow(row, result.reason));
      announce(notice);
      return;
    }
    if (result.code === "rejected") {
      const notice = result.notice || ATTACHMENT_UPLOAD_FAILED_COPY;
      patchRow(key, rejectedRowWithNotice(row, notice));
      announce(notice);
      return;
    }
    patchRow(key, transientFailureRow(row));
    announce(ATTACHMENT_UPLOAD_FAILED_COPY);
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
      patchRow(key, transientFailureRow(row));
      announce(ATTACHMENT_UPLOAD_FAILED_COPY);
      return;
    }

    const rowAfterIntent = getRow(key);
    if (!rowAfterIntent) {
      if (intent.status === "upload") {
        void removeAttachmentUploadAction({
          orgSlug,
          attachmentId: intent.attachmentId,
        }).catch(() => undefined);
      }
      return;
    }
    if (rowAfterIntent.busy) {
      if (intent.status === "upload") {
        void removeAttachmentUploadAction({
          orgSlug,
          attachmentId: intent.attachmentId,
        }).catch(() => undefined);
      }
      return;
    }
    if (intent.status === "error") {
      failIntent(key, intent);
      return;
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
      patchRow(key, transientFailureRow(row, intent.attachmentId));
      announce(ATTACHMENT_UPLOAD_FAILED_COPY);
      return;
    }

    const afterUpload = getRow(key);
    if (!afterUpload) return;
    patchRow(key, { progress: 100 });

    let verified: AttachmentVerifyActionResult;
    try {
      verified = await verifyAttachmentUploadAction({
        orgSlug,
        attachmentId: intent.attachmentId,
      });
    } catch {
      const row = getRow(key);
      if (!row || row.busy) return;
      patchRow(key, transientFailureRow(row, intent.attachmentId));
      announce(ATTACHMENT_UPLOAD_FAILED_COPY);
      return;
    }
    const rowAfterVerify = getRow(key);
    if (!rowAfterVerify) {
      if (verified.status === "uploaded") {
        void removeAttachmentUploadAction({
          orgSlug,
          attachmentId: verified.attachment.id,
        }).catch(() => undefined);
      }
      return;
    }
    // A removal already owns this row; let its outcome decide the final state.
    if (rowAfterVerify.busy) return;
    if (verified.status === "uploaded") {
      patchRow(key, uploadedRow(rowAfterVerify, verified.attachment));
      announce(
        attachmentUploadedAnnouncement(verified.attachment.originalFilename),
      );
      return;
    }
    failVerify(key, verified);
  }

  function addFiles(selected: File[]) {
    if (selected.length === 0) return;
    const working = [...filesRef.current];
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
        fileRejection ??
        validateAttachmentBatch(
          working
            .filter((row) => row.status !== "rejected")
            .map((row) => ({ sizeBytes: row.sizeBytes })),
          { contentType, sizeBytes },
        );

      if (rejection) {
        const rejected = rejectedRow(base, rejection);
        working.push({ ...base, ...rejected, file, contentType });
        announce(attachmentRejectionNotice(rejection));
        continue;
      }

      working.push(base);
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

      let result: AttachmentRemoveActionResult;
      try {
        result = await removeAttachmentUploadAction({
          orgSlug,
          attachmentId: row.attachmentId,
        });
      } catch {
        result = {
          status: "error",
          code: "failed",
          notice: ATTACHMENT_REMOVE_FAILED_COPY,
        };
      }
      if (!getRow(key)) return;
      if (
        result.status === "removed" ||
        (result.status === "error" && result.code === "not-found")
      ) {
        updateFiles((current) => current.filter((item) => item.key !== key));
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
          ? removeFailedUploadingRow(current)
          : removeFailedRow(current),
      );
      announce(ATTACHMENT_REMOVE_FAILED_COPY);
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
        let result: AttachmentRemoveActionResult;
        try {
          result = await removeAttachmentUploadAction({
            orgSlug,
            attachmentId: row.attachmentId,
          });
        } catch {
          result = {
            status: "error",
            code: "failed",
            notice: ATTACHMENT_REMOVE_FAILED_COPY,
          };
        }
        if (!getRow(key)) return;
        if (result.status === "error") {
          if (result.code === "unauthenticated") {
            handleSessionExpiredForRow(key);
            return;
          }
          if (result.code !== "not-found") {
            const current = getRow(key);
            if (!current) return;
            patchRow(key, removeFailedRow(current));
            announce(ATTACHMENT_REMOVE_FAILED_COPY);
            return;
          }
        }
      }
      if (!getRow(key)) return;
      patchRow(key, {
        status: "uploading",
        progress: 0,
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
        try {
          const result = await removeAttachmentUploadAction({
            orgSlug,
            attachmentId: row.attachmentId,
          });
          if (result.status === "error" && result.code === "unauthenticated") {
            triggerSessionExpired();
          }
        } catch {
          // Best effort on cancel: the lazy reaper recovers the rest.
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
    addFiles,
    remove,
    retry,
    abortAll,
    clearLocal,
    removeAllServerRows,
  };
}

export type AttachmentUploads = ReturnType<typeof useAttachmentUploads>;
