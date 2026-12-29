import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import pg from "pg";
import { describe, expect, it } from "vitest";

// Spike C (storage half) — local-only evidence for signed-upload transport,
// TQ-19 branch selection, direct-PUT rejection, TTL/reuse, private-bucket
// denial, signed download and HEAD/ranged-GET inspection. It only ever
// creates and removes its own `spike-c-<uuid>` private bucket and never
// touches the slice `attachments` bucket. The Realtime half belongs to S-09.
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);

const TEN_MB = 10 * 1024 * 1024;

function requiredEnv(name: string) {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `Spike C storage needs ${name}; run from the configured test env`,
    );
  }
  return value;
}

function assertLocalUrl(name: string, value: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${name} is not a valid URL; refusing to run Spike C`);
  }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (!LOCAL_HOSTS.has(host)) {
    throw new Error(
      `${name} points at non-local host ${host}; Spike C storage only runs against localhost/127.0.0.1`,
    );
  }
  return url;
}

const supabaseUrl = requiredEnv("NEXT_PUBLIC_SUPABASE_URL").replace(/\/+$/, "");
assertLocalUrl("NEXT_PUBLIC_SUPABASE_URL", supabaseUrl);
const publishableKey = requiredEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
const secretKey = requiredEnv("SUPABASE_SECRET_KEY");
const directDatabaseUrl = requiredEnv("DIRECT_DATABASE_URL");
assertLocalUrl("DIRECT_DATABASE_URL", directDatabaseUrl);
const storageUrl = `${new URL(supabaseUrl).origin}/storage/v1`;

type HttpObservation = {
  status: number;
  ok: boolean;
  body: string;
  headers: Record<string, string>;
};

function headersRecord(headers: Headers) {
  return Object.fromEntries(
    [...headers.entries()].filter(([key]) =>
      [
        "content-type",
        "content-length",
        "content-range",
        "content-disposition",
        "cache-control",
        "etag",
        "accept-ranges",
      ].includes(key),
    ),
  );
}

async function rawRequest(
  url: string,
  init: RequestInit = {},
): Promise<HttpObservation> {
  const response = await fetch(url, init);
  const body = await response.text();
  return {
    status: response.status,
    ok: response.ok,
    body,
    headers: headersRecord(response.headers),
  };
}

async function rawBytesRequest(url: string, init: RequestInit = {}) {
  const response = await fetch(url, init);
  const buffer = new Uint8Array(await response.arrayBuffer());
  return {
    status: response.status,
    ok: response.ok,
    bytes: buffer,
    headers: headersRecord(response.headers),
  };
}

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    return JSON.parse(
      Buffer.from(parts[1], "base64url").toString("utf8"),
    ) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function tokenTiming(token: string) {
  const payload = decodeJwtPayload(token);
  if (!payload) {
    return { format: "opaque", length: token.length };
  }
  const iat = typeof payload.iat === "number" ? payload.iat : null;
  const exp = typeof payload.exp === "number" ? payload.exp : null;
  return {
    format: "jwt",
    role: payload.role ?? null,
    iat,
    exp,
    ttlSeconds: iat !== null && exp !== null ? exp - iat : null,
  };
}

function quoteIdent(identifier: string) {
  return `"${identifier.replaceAll('"', '""')}"`;
}

function quoteLiteral(literal: string) {
  return `'${literal.replaceAll("'", "''")}'`;
}

function pngProbeBytes(label: string) {
  const header = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  ]);
  const suffix = new TextEncoder().encode(label);
  const bytes = new Uint8Array(header.length + suffix.length);
  bytes.set(header);
  bytes.set(suffix, header.length);
  return bytes;
}

function browserUploadForm(
  bytes: Uint8Array<ArrayBuffer>,
  contentType: string,
) {
  const form = new FormData();
  form.append("cacheControl", "3600");
  form.append("", new File([bytes], "probe.png", { type: contentType }));
  return form;
}

async function uploadWithBrowserShape(input: {
  signedUrl: string;
  accessToken: string;
  bytes: Uint8Array<ArrayBuffer>;
  contentType: string;
  upsert: boolean;
  authorization?: "user" | "none";
}): Promise<HttpObservation> {
  const headers: Record<string, string> = {
    apikey: publishableKey,
    "x-upsert": String(input.upsert),
  };
  if (input.authorization !== "none") {
    headers.authorization = `Bearer ${input.accessToken}`;
  }
  return rawRequest(input.signedUrl, {
    method: "PUT",
    headers,
    body: browserUploadForm(input.bytes, input.contentType),
  });
}

async function createConfirmedUser(
  admin: SupabaseClient,
  key: string,
): Promise<{ id: string; email: string; password: string }> {
  const email = `spike-c-${key}-${randomUUID().slice(0, 8)}@example.test`;
  const password = `SpikeC!${randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error || !data.user) {
    throw new Error(
      `could not create the temporary confirmed Spike C user ${email}: ${error?.message}`,
    );
  }
  return { id: data.user.id, email, password };
}

async function signInUser(email: string, password: string) {
  const client = createClient(supabaseUrl, publishableKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data, error } = await client.auth.signInWithPassword({
    email,
    password,
  });
  if (error || !data.session) {
    throw new Error(
      `could not sign in the temporary Spike C user ${email}: ${error?.message}`,
    );
  }
  return { client, accessToken: data.session.access_token };
}

describe("Spike C local storage", () => {
  it("records the TQ-19 branch and storage semantics on a temporary bucket", async () => {
    const admin = createClient(supabaseUrl, secretKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const db = new pg.Client({ connectionString: directDatabaseUrl });
    await db.connect();

    const evidence: Record<string, unknown> = {};

    const tempBucket = `spike-c-${randomUUID()}`;
    expect(tempBucket).not.toBe("attachments");
    expect(tempBucket).toMatch(/^spike-c-[0-9a-f-]{36}$/);

    let bucketCreated = false;
    let policyName: string | undefined;
    const userIds: string[] = [];

    const cleanup = async () => {
      const cleanupErrors: string[] = [];

      if (policyName) {
        try {
          await db.query(
            `drop policy if exists ${quoteIdent(policyName)} on storage.objects`,
          );
        } catch (error) {
          cleanupErrors.push(`drop policy: ${String(error)}`);
        }
      }

      if (bucketCreated) {
        try {
          const { error } = await admin.storage.emptyBucket(tempBucket);
          if (error) {
            cleanupErrors.push(`empty bucket: ${error.message}`);
          }
        } catch (error) {
          cleanupErrors.push(`empty bucket: ${String(error)}`);
        }
        try {
          const { error } = await admin.storage.deleteBucket(tempBucket);
          if (error) {
            cleanupErrors.push(`delete bucket: ${error.message}`);
          }
        } catch (error) {
          cleanupErrors.push(`delete bucket: ${String(error)}`);
        }
      }

      for (const userId of userIds) {
        try {
          const { error } = await admin.auth.admin.deleteUser(userId);
          if (error) {
            cleanupErrors.push(`delete user ${userId}: ${error.message}`);
          }
        } catch (error) {
          cleanupErrors.push(`delete user ${userId}: ${String(error)}`);
        }
      }

      // Verify all temporary resources are gone with the direct connection.
      try {
        if (policyName) {
          const policies = await db.query(
            `select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = $1`,
            [policyName],
          );
          if (policies.rowCount !== 0) {
            cleanupErrors.push(`policy ${policyName} still present`);
          }
        }
        if (bucketCreated) {
          const buckets = await db.query(
            `select 1 from storage.buckets where id = $1`,
            [tempBucket],
          );
          if (buckets.rowCount !== 0) {
            cleanupErrors.push(`bucket ${tempBucket} still present`);
          }
          const objects = await db.query(
            `select 1 from storage.objects where bucket_id = $1`,
            [tempBucket],
          );
          if (objects.rowCount !== 0) {
            cleanupErrors.push(`objects still present in ${tempBucket}`);
          }
        }
        if (userIds.length > 0) {
          const users = await db.query(
            `select id from auth.users where id = any($1::uuid[])`,
            [userIds],
          );
          if (users.rowCount !== 0) {
            cleanupErrors.push(
              `auth users still present: ${userIds.join(", ")}`,
            );
          }
        }
      } catch (error) {
        cleanupErrors.push(`cleanup verification: ${String(error)}`);
      }

      await db.end();
      if (cleanupErrors.length > 0) {
        throw new Error(
          `Spike C cleanup did not complete cleanly:\n${cleanupErrors.join("\n")}`,
        );
      }
    };

    try {
      // 1. Local Storage reachability (the stock config fails here with 503).
      const reachable = await admin.storage.listBuckets();
      if (reachable.error || !reachable.data) {
        throw new Error(
          `local Storage is unreachable or disabled at ${storageUrl}: ${reachable.error?.message ?? "no bucket data"}`,
        );
      }
      evidence.storageReachable = {
        endpoint: storageUrl,
        bucketCount: reachable.data.length,
      };

      // 2. Temporary private bucket with the product 10 MB limit.
      const beforeBuckets = reachable.data.map((bucket) => bucket.name);
      expect(beforeBuckets).not.toContain(tempBucket);
      const created = await admin.storage.createBucket(tempBucket, {
        public: false,
        fileSizeLimit: TEN_MB,
      });
      if (created.error) {
        throw new Error(
          `could not create temp bucket: ${created.error.message}`,
        );
      }
      bucketCreated = true;
      const bucketInfo = await admin.storage.getBucket(tempBucket);
      if (bucketInfo.error || !bucketInfo.data) {
        throw new Error(
          `could not read temp bucket: ${bucketInfo.error?.message}`,
        );
      }
      evidence.bucket = {
        id: bucketInfo.data.id,
        name: bucketInfo.data.name,
        public: bucketInfo.data.public,
        fileSizeLimit: bucketInfo.data.file_size_limit,
        isSliceBucket: bucketInfo.data.name === "attachments",
      };
      expect(bucketInfo.data.public).toBe(false);
      expect(bucketInfo.data.file_size_limit).toBe(TEN_MB);

      // 3. Temporary confirmed auth user signed in with password for a real
      // user JWT on an anon/publishable-key Supabase client.
      const user = await createConfirmedUser(admin, "primary");
      userIds.push(user.id);
      const signedIn = await signInUser(user.email, user.password);
      const accessToken = signedIn.accessToken;
      const jwtPayload = decodeJwtPayload(accessToken);
      evidence.userJwt = {
        role: jwtPayload?.role ?? null,
        aud: jwtPayload?.aud ?? null,
        sub: jwtPayload?.sub ?? null,
        matchesCreatedUser: jwtPayload?.sub === user.id,
      };
      expect(jwtPayload?.role).toBe("authenticated");
      expect(jwtPayload?.sub).toBe(user.id);

      const policiesBefore = await db.query<{
        policyname: string;
        cmd: string;
        roles: string[] | null;
      }>(
        `select policyname, cmd, roles from pg_policies
          where schemaname = 'storage' and tablename = 'objects'
            and (
              coalesce(qual, '') like '%' || $1 || '%'
              or coalesce(with_check, '') like '%' || $1 || '%'
            )
          order by policyname`,
        [tempBucket],
      );
      evidence.storageObjectPoliciesBefore = policiesBefore.rows;
      const insertPoliciesBefore = policiesBefore.rows.filter(
        (policy) => policy.cmd === "INSERT",
      );
      expect(insertPoliciesBefore).toEqual([]);

      // 4. TQ-19 run (a): no storage.objects INSERT policy, as anon key with
      // the real user JWT.
      const pathA = randomUUID();
      const bytesA = pngProbeBytes("spike-c-run-a-no-insert-policy");
      const mintA = await signedIn.client.storage
        .from(tempBucket)
        .createSignedUploadUrl(pathA, { upsert: false });
      let runAUpload: HttpObservation | null = null;
      let runAStoredMatches = false;
      if (mintA.error || !mintA.data) {
        evidence.runA = {
          mintError: {
            name: mintA.error?.name ?? null,
            message: mintA.error?.message ?? null,
            statusCode: mintA.error?.statusCode ?? null,
          },
          passed: false,
        };
      } else {
        const tokenParam = new URL(mintA.data.signedUrl).searchParams.get(
          "token",
        );
        runAUpload = await uploadWithBrowserShape({
          signedUrl: mintA.data.signedUrl,
          accessToken,
          bytes: bytesA,
          contentType: "image/png",
          upsert: false,
        });
        if (runAUpload.ok) {
          const download = await admin.storage.from(tempBucket).download(pathA);
          if (!download.data) {
            runAStoredMatches = false;
          } else {
            const stored = new Uint8Array(await download.data.arrayBuffer());
            runAStoredMatches =
              stored.length === bytesA.length &&
              stored.every((value, index) => value === bytesA[index]);
          }
        }
        evidence.runA = {
          mint: {
            path: mintA.data.path,
            token: tokenTiming(mintA.data.token),
            signedUrlAbsolute: /^https?:\/\//.test(mintA.data.signedUrl),
            signedUrlShape: mintA.data.signedUrl.replace(
              /token=[^&]+/,
              "token=<redacted>",
            ),
            matchesReturnedToken: tokenParam === mintA.data.token,
          },
          upload: runAUpload,
          storedBytesMatch: runAStoredMatches,
          passed: false,
        };
      }
      const runAPassed =
        !mintA.error &&
        runAUpload !== null &&
        runAUpload.ok &&
        runAStoredMatches;
      (evidence.runA as Record<string, unknown>).passed = runAPassed;

      // 5. TQ-19 run (b): temporary permissive INSERT policy scoped to this
      // temporary bucket only.
      policyName = `spike_c_insert_${randomUUID().replaceAll("-", "")}`;
      await db.query(
        `create policy ${quoteIdent(policyName)} on storage.objects
         for insert to authenticated
         with check (bucket_id = ${quoteLiteral(tempBucket)})`,
      );
      const policiesDuring = await db.query<{
        policyname: string;
        cmd: string;
        roles: string[] | null;
      }>(
        `select policyname, cmd, roles from pg_policies
          where schemaname = 'storage' and tablename = 'objects'
          order by policyname`,
      );
      evidence.temporaryPolicy = {
        name: policyName,
        policiesDuring: policiesDuring.rows,
      };

      const pathB = randomUUID();
      const bytesB = pngProbeBytes("spike-c-run-b-temp-insert-policy");
      const contentTypeB = "image/png";
      const mintB = await signedIn.client.storage
        .from(tempBucket)
        .createSignedUploadUrl(pathB, { upsert: false });
      let runBUpload: HttpObservation | null = null;
      let runBStoredMatches = false;
      if (mintB.error || !mintB.data) {
        evidence.runB = {
          mintError: {
            name: mintB.error?.name ?? null,
            message: mintB.error?.message ?? null,
            statusCode: mintB.error?.statusCode ?? null,
          },
          passed: false,
        };
      } else {
        const uploadB = await uploadWithBrowserShape({
          signedUrl: mintB.data.signedUrl,
          accessToken,
          bytes: bytesB,
          contentType: contentTypeB,
          upsert: false,
        });
        runBUpload = uploadB;
        if (uploadB.ok) {
          const download = await admin.storage.from(tempBucket).download(pathB);
          if (!download.data) {
            runBStoredMatches = false;
          } else {
            const stored = new Uint8Array(await download.data.arrayBuffer());
            runBStoredMatches =
              stored.length === bytesB.length &&
              stored.every((value, index) => value === bytesB[index]);
          }
        }
        evidence.runB = {
          mint: {
            path: mintB.data.path,
            token: tokenTiming(mintB.data.token),
            signedUrlAbsolute: /^https?:\/\//.test(mintB.data.signedUrl),
            signedUrlShape: mintB.data.signedUrl.replace(
              /token=[^&]+/,
              "token=<redacted>",
            ),
          },
          upload: uploadB,
          storedBytesMatch: runBStoredMatches,
          passed: false,
        };
      }
      const runBPassed =
        !mintB.error &&
        runBUpload !== null &&
        runBUpload.ok &&
        runBStoredMatches;
      (evidence.runB as Record<string, unknown>).passed = runBPassed;

      const tq19Branch = runAPassed
        ? "Branch A"
        : runBPassed
          ? "Branch B"
          : "invalid";
      evidence.tq19 = {
        runANoInsertPolicy: runAPassed ? "pass" : "fail",
        runBTemporaryInsertPolicy: runBPassed ? "pass" : "fail",
        result: tq19Branch,
      };

      // Also create a second temporary user and mint a target for a path
      // belonging to them (used by the direct-PUT matrix below). Minting runs
      // while the temporary INSERT policy exists so this works in either
      // branch.
      const otherUser = await createConfirmedUser(admin, "other");
      userIds.push(otherUser.id);
      const otherSignedIn = await signInUser(
        otherUser.email,
        otherUser.password,
      );
      const pathOther = randomUUID();
      const mintOther = await otherSignedIn.client.storage
        .from(tempBucket)
        .createSignedUploadUrl(pathOther, { upsert: false });
      evidence.otherUserTarget = mintOther.error
        ? {
            mintError: {
              message: mintOther.error.message,
              statusCode: mintOther.error.statusCode,
            },
          }
        : {
            path: mintOther.data?.path ?? pathOther,
            signedUrlAbsolute: /^https?:\/\//.test(
              mintOther.data?.signedUrl ?? "",
            ),
          };

      // Optional P0 note: a separate target uploaded with token + apikey only
      // (no Authorization header). P3 always sends the production shape.
      const pathTokenOnly = randomUUID();
      const mintTokenOnly = await signedIn.client.storage
        .from(tempBucket)
        .createSignedUploadUrl(pathTokenOnly, { upsert: false });

      // 6. Drop the temporary policy before direct-PUT and reuse proofs, so
      // the temporary bucket again has no INSERT policy.
      await db.query(
        `drop policy if exists ${quoteIdent(policyName)} on storage.objects`,
      );
      policyName = undefined;
      const policiesAfter = await db.query<{ policyname: string }>(
        `select policyname from pg_policies
          where schemaname = 'storage' and tablename = 'objects'
          order by policyname`,
      );
      evidence.storageObjectPoliciesAfterDrop = policiesAfter.rows;

      let tokenOnlyUpload: HttpObservation | null = null;
      let tokenOnlyStoredMatches = false;
      if (mintTokenOnly.data) {
        tokenOnlyUpload = await uploadWithBrowserShape({
          signedUrl: mintTokenOnly.data.signedUrl,
          accessToken,
          bytes: bytesB,
          contentType: contentTypeB,
          upsert: false,
          authorization: "none",
        });
        if (tokenOnlyUpload.ok) {
          const download = await admin.storage
            .from(tempBucket)
            .download(pathTokenOnly);
          if (download.data) {
            const stored = new Uint8Array(await download.data.arrayBuffer());
            tokenOnlyStoredMatches =
              stored.length === bytesB.length &&
              stored.every((value, index) => value === bytesB[index]);
          }
        }
      }
      evidence.tokenAndApikeyOnlyUpload = mintTokenOnly.data
        ? {
            upload: tokenOnlyUpload,
            storedBytesMatch: tokenOnlyStoredMatches,
          }
        : {
            mintError: {
              message: mintTokenOnly.error?.message ?? null,
              statusCode: mintTokenOnly.error?.statusCode ?? null,
            },
          };

      evidence.requestShape = {
        mintCaller:
          "createClient(NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) after signInWithPassword; storage.from(bucket).createSignedUploadUrl(path, { upsert: false })",
        minEndpoint: `POST ${storageUrl}/object/upload/sign/${tempBucket}/${mintB.data?.path ?? pathB}`,
        mintHeaders: {
          apikey: publishableKey,
          authorization: "Bearer <real user JWT>",
          "content-type": "application/json",
        },
        mintBody: "{}",
        uploadEndpoint: mintB.data
          ? mintB.data.signedUrl.replace(
              /token=[^&]+/,
              "token=<signed-upload-token>",
            )
          : null,
        uploadMethod: "PUT",
        uploadHeaders: {
          apikey: publishableKey,
          authorization: "Bearer <real user JWT>",
          "x-upsert": "false",
          "content-type": "multipart/form-data; boundary=<generated>",
        },
        uploadFormData: {
          cacheControl: "3600",
          "": `File(name="probe.png", type="${contentTypeB}", size=${bytesB.length})`,
        },
      };

      // 7. Direct PUT matrix without any signed target.
      const unreservedPath = randomUUID();
      const directPutUnreserved = await rawRequest(
        `${storageUrl}/object/${tempBucket}/${unreservedPath}`,
        {
          method: "PUT",
          headers: {
            apikey: publishableKey,
            authorization: `Bearer ${accessToken}`,
            "content-type": "image/png",
          },
          body: bytesB,
        },
      );
      const directPutOtherUserPath = await rawRequest(
        `${storageUrl}/object/${tempBucket}/${pathOther}`,
        {
          method: "PUT",
          headers: {
            apikey: publishableKey,
            authorization: `Bearer ${accessToken}`,
            "content-type": "image/png",
          },
          body: bytesB,
        },
      );
      // A pending path whose signed target is no longer valid (consumed
      // token; the actual 7200 s expiry was read from the token, not waited).
      const directPutExpiredOrConsumedPendingPath = await rawRequest(
        `${storageUrl}/object/${tempBucket}/${pathB}`,
        {
          method: "PUT",
          headers: {
            apikey: publishableKey,
            authorization: `Bearer ${accessToken}`,
            "content-type": "image/png",
          },
          body: bytesB,
        },
      );
      const directPutXUpsertTrue = await rawRequest(
        `${storageUrl}/object/${tempBucket}/${pathB}`,
        {
          method: "PUT",
          headers: {
            apikey: publishableKey,
            authorization: `Bearer ${accessToken}`,
            "content-type": "image/png",
            "x-upsert": "true",
          },
          body: bytesB,
        },
      );
      evidence.directPutMatrix = {
        unreservedUuid: directPutUnreserved,
        otherUserPath: directPutOtherUserPath,
        expiredOrConsumedPendingPath: directPutExpiredOrConsumedPendingPath,
        xUpsertTrue: directPutXUpsertTrue,
      };

      // 8. Second PUT on the consumed signed token and with x-upsert:true
      // must not overwrite the verified bytes.
      const overwriteBytes = pngProbeBytes(
        "OVERWRITE-ATTEMPT-SPIKE-C-SECOND-PUT",
      );
      const secondPutConsumed = mintB.data
        ? await uploadWithBrowserShape({
            signedUrl: mintB.data.signedUrl,
            accessToken,
            bytes: overwriteBytes,
            contentType: contentTypeB,
            upsert: false,
          })
        : null;
      const secondPutConsumedUpsertTrue = mintB.data
        ? await uploadWithBrowserShape({
            signedUrl: mintB.data.signedUrl,
            accessToken,
            bytes: overwriteBytes,
            contentType: contentTypeB,
            upsert: true,
          })
        : null;
      const afterReuseDownload = await admin.storage
        .from(tempBucket)
        .download(pathB);
      let bytesUnchangedAfterReuse = false;
      if (afterReuseDownload.data) {
        const stored = new Uint8Array(
          await afterReuseDownload.data.arrayBuffer(),
        );
        bytesUnchangedAfterReuse =
          stored.length === bytesB.length &&
          stored.every((value, index) => value === bytesB[index]);
      }
      evidence.reuse = {
        secondPutConsumedToken: secondPutConsumed,
        secondPutConsumedTokenUpsertTrue: secondPutConsumedUpsertTrue,
        directPutXUpsertTrue,
        storedBytesUnchanged: bytesUnchangedAfterReuse,
      };

      // 9. Private-bucket public denial and signed download read.
      const publicUrl = admin.storage
        .from(tempBucket)
        .getPublicUrl(pathB, { download: "probe.png" }).data.publicUrl;
      const publicNoAuth = await rawRequest(publicUrl);
      const publicAnonKeyOnly = await rawRequest(publicUrl, {
        headers: { apikey: publishableKey },
      });
      const authenticatedDirectGet = await rawRequest(
        `${storageUrl}/object/${tempBucket}/${pathB}`,
        {
          headers: {
            apikey: publishableKey,
            authorization: `Bearer ${accessToken}`,
          },
        },
      );
      const userMintDownload = await signedIn.client.storage
        .from(tempBucket)
        .createSignedUrl(pathB, 60, { download: "probe.png" });
      const signedDownload = await admin.storage
        .from(tempBucket)
        .createSignedUrl(pathB, 60, { download: "probe.png" });
      let signedDownloadResponse: Awaited<
        ReturnType<typeof rawBytesRequest>
      > | null = null;
      let signedDownloadMatches = false;
      let signedDownloadTokenShape: Record<string, unknown> | null = null;
      if (signedDownload.data) {
        const downloadToken = new URL(
          signedDownload.data.signedUrl,
        ).searchParams.get("token");
        signedDownloadTokenShape = downloadToken
          ? tokenTiming(downloadToken)
          : null;
        signedDownloadResponse = await rawBytesRequest(
          signedDownload.data.signedUrl,
        );
        if (signedDownloadResponse.ok) {
          signedDownloadMatches =
            signedDownloadResponse.bytes.length === bytesB.length &&
            signedDownloadResponse.bytes.every(
              (value, index) => value === bytesB[index],
            );
        }
      }
      evidence.privateBucket = {
        publicUrlShape: publicUrl.replace(/token=[^&]+/, "token=<redacted>"),
        publicUrlNoAuth: publicNoAuth,
        publicUrlAnonKeyOnly: publicAnonKeyOnly,
        authenticatedDirectGet,
        userMintDownload: userMintDownload.data
          ? { signedUrlPresent: true }
          : {
              error: {
                message: userMintDownload.error?.message ?? null,
                statusCode: userMintDownload.error?.statusCode ?? null,
              },
            },
        signedDownload: signedDownload.data
          ? {
              absolute: /^https?:\/\//.test(signedDownload.data.signedUrl),
              signedUrlShape: signedDownload.data.signedUrl.replace(
                /token=[^&]+/,
                "token=<redacted>",
              ),
              token: signedDownloadTokenShape,
              response: signedDownloadResponse
                ? {
                    status: signedDownloadResponse.status,
                    ok: signedDownloadResponse.ok,
                    headers: signedDownloadResponse.headers,
                    byteLength: signedDownloadResponse.bytes.length,
                    matchesUploadedBytes: signedDownloadMatches,
                  }
                : null,
            }
          : { error: signedDownload.error?.message ?? null },
      };

      // 10. HEAD and ranged GET/206 for inspectStoredObject.
      let headObservation: {
        status: number;
        ok: boolean;
        headers: Record<string, string>;
      } | null = null;
      let rangeObservation: {
        status: number;
        ok: boolean;
        headers: Record<string, string>;
        byteLength: number;
        prefixHex: string;
      } | null = null;
      if (signedDownload.data) {
        const headResponse = await fetch(signedDownload.data.signedUrl, {
          method: "HEAD",
        });
        headObservation = {
          status: headResponse.status,
          ok: headResponse.ok,
          headers: headersRecord(headResponse.headers),
        };
        const rangeResponse = await fetch(signedDownload.data.signedUrl, {
          headers: { Range: "bytes=0-7" },
        });
        const rangeBytes = new Uint8Array(await rangeResponse.arrayBuffer());
        rangeObservation = {
          status: rangeResponse.status,
          ok: rangeResponse.ok,
          headers: headersRecord(rangeResponse.headers),
          byteLength: rangeBytes.length,
          prefixHex: Buffer.from(rangeBytes).toString("hex"),
        };
      }
      evidence.inspection = {
        head: headObservation,
        rangedGet: rangeObservation,
      };

      // 11. Optionally dump evidence before asserting (TCKTR_SPIKE_C_EVIDENCE=1).
      if (process.env.TCKTR_SPIKE_C_EVIDENCE === "1") {
        console.log("SPIKE_C_EVIDENCE");
        console.log(JSON.stringify(evidence, null, 2));
      }

      expect(runBPassed).toBe(true);
      expect(["Branch A", "Branch B"]).toContain(tq19Branch);
      expect(directPutUnreserved.ok).toBe(false);
      expect(directPutUnreserved.body).toContain(
        "new row violates row-level security policy",
      );
      expect(directPutOtherUserPath.ok).toBe(false);
      expect(directPutOtherUserPath.body).toContain(
        "new row violates row-level security policy",
      );
      expect(directPutExpiredOrConsumedPendingPath.ok).toBe(false);
      expect(directPutExpiredOrConsumedPendingPath.body).toContain(
        "new row violates row-level security policy",
      );
      expect(directPutXUpsertTrue.ok).toBe(false);
      expect(directPutXUpsertTrue.body).toContain(
        "new row violates row-level security policy",
      );
      expect(secondPutConsumed?.ok).toBe(false);
      expect(secondPutConsumed?.body).toContain("The resource already exists");
      expect(secondPutConsumedUpsertTrue?.ok).toBe(false);
      expect(secondPutConsumedUpsertTrue?.body).toContain(
        "The resource already exists",
      );
      expect(bytesUnchangedAfterReuse).toBe(true);
      expect(publicNoAuth.ok).toBe(false);
      expect(publicAnonKeyOnly.ok).toBe(false);
      expect(authenticatedDirectGet.ok).toBe(false);
      expect(authenticatedDirectGet.body).toContain("Object not found");
      expect(userMintDownload.error).not.toBeNull();
      expect(signedDownloadMatches).toBe(true);
      expect(headObservation?.status).toBe(200);
      expect(
        Number(
          (headObservation?.headers as Record<string, string>)[
            "content-length"
          ],
        ),
      ).toBe(bytesB.length);
      expect(rangeObservation?.status).toBe(206);
      expect(rangeObservation?.headers["content-range"]).toBe(
        `bytes 0-7/${bytesB.length}`,
      );
      expect(rangeObservation?.prefixHex).toBe("89504e470d0a1a0a");
    } finally {
      await cleanup();
    }
  });
});
