import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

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

// User-scoped caller (publishable key + request session/JWT), never the secret
// key; calls createSignedUploadUrl(path, { upsert: false }).
export async function mintUploadTarget(
  _client: SupabaseClient,
  _path: string,
): Promise<SignedUploadTarget> {
  throw new Error("not implemented");
}

// Server-only secret client: verification/deletion/download signing.
export async function inspectStoredObject(_input: {
  path: string;
  reservedSizeBytes: number;
  contentType: string;
}): Promise<StoredObjectInspection> {
  throw new Error("not implemented");
}

export async function mintDownloadUrl(
  _path: string,
  _downloadFilename: string,
): Promise<string> {
  throw new Error("not implemented");
}

export async function deleteStoredObject(_path: string): Promise<void> {
  throw new Error("not implemented");
}
