import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { matchesMagicBytes } from "./magic-bytes";

export const ATTACHMENTS_BUCKET = "attachments";
export const ATTACHMENT_DOWNLOAD_URL_TTL_SECONDS = 60;

export type SignedUploadTarget = {
  bucket: string;
  path: string;
  token: string;
  signedUrl: string; // absolute
};

export type StoredObjectInspection =
  | { status: "ok"; sizeBytes: number }
  | { status: "missing" }
  | { status: "too-large"; sizeBytes: number }
  | { status: "type-mismatch" };

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is not set; storage operations cannot run`);
  }
  return value;
}

// Server-only secret client: used only for verification, deletion and download
// signing, never for upload-target minting or domain-table queries.
function storageAdminClient(): SupabaseClient {
  const url = requiredEnv("NEXT_PUBLIC_SUPABASE_URL");
  const key = requiredEnv("SUPABASE_SECRET_KEY");
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function isNotFoundError(
  error: { statusCode?: string | number; message?: string } | null,
): boolean {
  if (!error) return false;
  if (Number(error.statusCode) === 404) return true;
  return /not found|no such key|no such object/i.test(error.message ?? "");
}

// User-scoped caller (publishable key + request session/JWT), never the secret
// key; calls createSignedUploadUrl(path, { upsert: false }).
export async function mintUploadTarget(
  client: SupabaseClient,
  path: string,
): Promise<SignedUploadTarget> {
  const result = await client.storage
    .from(ATTACHMENTS_BUCKET)
    .createSignedUploadUrl(path, { upsert: false });
  if (result.error || !result.data) {
    throw new Error(
      `Could not mint upload target: ${result.error?.message ?? "no target returned"}`,
    );
  }
  return {
    bucket: ATTACHMENTS_BUCKET,
    path: result.data.path || path,
    token: result.data.token,
    signedUrl: result.data.signedUrl,
  };
}

// Server-only secret client: verification/deletion/download signing.
export async function inspectStoredObject(input: {
  path: string;
  reservedSizeBytes: number;
  contentType: string;
}): Promise<StoredObjectInspection> {
  const admin = storageAdminClient();
  const signed = await admin.storage
    .from(ATTACHMENTS_BUCKET)
    .createSignedUrl(input.path, ATTACHMENT_DOWNLOAD_URL_TTL_SECONDS);
  if (signed.error || !signed.data) {
    if (isNotFoundError(signed.error)) {
      return { status: "missing" };
    }
    throw new Error(
      `Could not sign stored object for inspection: ${signed.error?.message ?? "no URL returned"}`,
    );
  }

  const head = await fetch(signed.data.signedUrl, { method: "HEAD" });
  if (head.status === 404) {
    return { status: "missing" };
  }
  if (!head.ok) {
    throw new Error(`Stored object HEAD failed with HTTP ${head.status}`);
  }
  const contentLength = head.headers.get("content-length")?.trim();
  if (!contentLength || !/^\d+$/.test(contentLength)) {
    throw new Error("Stored object HEAD did not report a valid length");
  }
  const actualSizeBytes = Number(contentLength);
  if (!Number.isSafeInteger(actualSizeBytes)) {
    throw new Error("Stored object HEAD did not report a valid length");
  }

  if (actualSizeBytes > input.reservedSizeBytes) {
    return { status: "too-large", sizeBytes: actualSizeBytes };
  }

  const storedContentType = head.headers
    .get("content-type")
    ?.split(";")[0]
    ?.trim()
    .toLowerCase();
  if (
    storedContentType &&
    storedContentType !== input.contentType.trim().toLowerCase()
  ) {
    return { status: "type-mismatch" };
  }

  let leadingBytes = new Uint8Array();
  if (actualSizeBytes > 0) {
    const end = Math.min(actualSizeBytes, 4096) - 1;
    const ranged = await fetch(signed.data.signedUrl, {
      headers: { Range: `bytes=0-${end}` },
    });
    if (ranged.status === 404) {
      return { status: "missing" };
    }
    if (!ranged.ok) {
      throw new Error(
        `Stored object ranged GET failed with HTTP ${ranged.status}`,
      );
    }
    leadingBytes = new Uint8Array(await ranged.arrayBuffer()).subarray(0, 4096);
  }

  if (
    !matchesMagicBytes(input.contentType, leadingBytes, {
      trailingBytesTruncated: actualSizeBytes > leadingBytes.length,
    })
  ) {
    return { status: "type-mismatch" };
  }
  return { status: "ok", sizeBytes: actualSizeBytes };
}

export async function mintDownloadUrl(
  path: string,
  downloadFilename: string,
): Promise<string> {
  const admin = storageAdminClient();
  const result = await admin.storage
    .from(ATTACHMENTS_BUCKET)
    .createSignedUrl(path, ATTACHMENT_DOWNLOAD_URL_TTL_SECONDS, {
      download: downloadFilename,
    });
  if (result.error || !result.data) {
    throw new Error(
      `Could not sign download URL: ${result.error?.message ?? "no URL returned"}`,
    );
  }
  return result.data.signedUrl;
}

export async function deleteStoredObject(path: string): Promise<void> {
  const admin = storageAdminClient();
  const result = await admin.storage.from(ATTACHMENTS_BUCKET).remove([path]);
  if (result.error) {
    if (isNotFoundError(result.error)) {
      return;
    }
    throw new Error(
      `Could not delete stored object: ${result.error.message ?? "unknown error"}`,
    );
  }
}
