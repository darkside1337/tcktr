import "server-only";
import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { assertRealIdentityClaims } from "@/lib/auth/identity";
import { matchesMagicBytes } from "./magic-bytes";

export const ATTACHMENTS_BUCKET = "attachments";
export const ATTACHMENT_DOWNLOAD_URL_TTL_SECONDS = 60;
export const AVATARS_BUCKET = "avatars";
export const AVATAR_DOWNLOAD_URL_TTL_SECONDS = 60;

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

// Server-only secret client: listing, verification, deletion and download
// signing; it never queries domain tables and is never exposed to the browser.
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
    if (ranged.status !== 206) {
      throw new Error(
        `Stored object ranged GET failed with HTTP ${ranged.status}`,
      );
    }
    const expectedContentRange = `bytes 0-${end}/${actualSizeBytes}`;
    const contentRange = ranged.headers.get("content-range")?.trim();
    if (contentRange !== expectedContentRange) {
      throw new Error(
        `Stored object ranged GET returned unexpected Content-Range: ${contentRange ?? "none"}`,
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

async function removeObjects(
  bucket: string,
  paths: readonly string[],
  label: string,
): Promise<void> {
  if (paths.length === 0) return;
  const admin = storageAdminClient();
  const result = await admin.storage.from(bucket).remove([...paths]);
  if (result.error) {
    if (isNotFoundError(result.error)) {
      return;
    }
    throw new Error(
      `Could not delete ${label}: ${result.error.message ?? "unknown error"}`,
    );
  }
}

export async function deleteStoredObject(path: string): Promise<void> {
  await removeObjects(ATTACHMENTS_BUCKET, [path], "stored object");
}

export async function deleteStoredObjects(
  paths: readonly string[],
): Promise<void> {
  await removeObjects(ATTACHMENTS_BUCKET, paths, "stored object");
}

export async function uploadAvatarObject(input: {
  userId: string;
  bytes: Uint8Array;
  contentType: "image/png" | "image/jpeg" | "image/webp";
}): Promise<{ path: string }> {
  // Service-role uploads still require a verified real identity: demo,
  // legacy, orphan, mismatch and revoked identities are denied here.
  await assertRealIdentityClaims({
    sub: input.userId,
    claims: { sub: input.userId },
  });
  const admin = storageAdminClient();
  const path = `${input.userId}/${randomUUID()}`;
  const result = await admin.storage
    .from(AVATARS_BUCKET)
    .upload(path, input.bytes, {
      contentType: input.contentType,
      upsert: false,
    });
  if (result.error) {
    throw new Error(
      `Could not upload avatar object: ${result.error.message ?? "unknown error"}`,
    );
  }
  return { path };
}

export async function removeAvatarObject(path: string): Promise<void> {
  await removeObjects(AVATARS_BUCKET, [path], "avatar object");
}

export async function removeAvatarObjects(
  paths: readonly string[],
): Promise<void> {
  await removeObjects(AVATARS_BUCKET, paths, "avatar object");
}

export async function createAvatarSignedUrl(path: string): Promise<string> {
  const admin = storageAdminClient();
  const result = await admin.storage
    .from(AVATARS_BUCKET)
    .createSignedUrl(path, AVATAR_DOWNLOAD_URL_TTL_SECONDS);
  if (result.error || !result.data) {
    throw new Error(
      `Could not sign avatar URL: ${result.error?.message ?? "no URL returned"}`,
    );
  }
  return result.data.signedUrl;
}

export const STORAGE_LIST_PAGE_SIZE = 1000;

export type StoredObjectPage = {
  paths: string[];
  nextOffset: number | null;
};

export type StorageAdmin = {
  listPage: (input?: {
    offset?: number;
    limit?: number;
  }) => Promise<StoredObjectPage>;
  deleteObject: (path: string) => Promise<void>;
};

// One Supabase client for a whole maintenance run: listing pages and deleting
// every object in the run share it instead of building a client per call.
export function createStorageAdmin(): StorageAdmin {
  const admin = storageAdminClient();
  return {
    async listPage(input = {}) {
      const limit = input.limit ?? STORAGE_LIST_PAGE_SIZE;
      const offset = input.offset ?? 0;
      const result = await admin.storage
        .from(ATTACHMENTS_BUCKET)
        .list("", { limit, offset });
      if (result.error) {
        throw new Error(
          `Could not list stored objects: ${result.error.message ?? "unknown error"}`,
        );
      }
      const page = result.data ?? [];
      return {
        paths: page
          .filter((item) => item.id !== null && item.name)
          .map((item) => item.name),
        nextOffset: page.length < limit ? null : offset + limit,
      };
    },
    async deleteObject(path) {
      const result = await admin.storage
        .from(ATTACHMENTS_BUCKET)
        .remove([path]);
      if (result.error) {
        if (isNotFoundError(result.error)) {
          return;
        }
        throw new Error(
          `Could not delete stored object: ${result.error.message ?? "unknown error"}`,
        );
      }
    },
  };
}
