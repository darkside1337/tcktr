import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  AttachmentRejectedError,
  ForbiddenError,
  NotFoundError,
  QuotaExceededError,
  UnauthenticatedError,
} from "../../../lib/observability/errors";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  resolveOrganizationForClaims: vi.fn(),
  cookies: vi.fn(),
  createServerSupabaseClient: vi.fn(),
  mintUploadTarget: vi.fn(),
  createAttachmentUpload: vi.fn(),
  verifyAttachmentUpload: vi.fn(),
  removeAttachmentUpload: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/headers", () => ({ cookies: mocks.cookies }));
vi.mock("../../../lib/auth/server", () => ({
  requireUser: mocks.requireUser,
  createServerSupabaseClient: mocks.createServerSupabaseClient,
}));
vi.mock("../../../lib/tenant/resolve-organization", () => ({
  resolveOrganizationForClaims: mocks.resolveOrganizationForClaims,
}));
vi.mock("../../../lib/storage", () => ({
  ATTACHMENTS_BUCKET: "attachments",
  mintUploadTarget: mocks.mintUploadTarget,
}));
vi.mock("../mutations", () => ({
  createAttachmentUpload: mocks.createAttachmentUpload,
  verifyAttachmentUpload: mocks.verifyAttachmentUpload,
  removeAttachmentUpload: mocks.removeAttachmentUpload,
}));

import {
  removeAttachmentUploadAction,
  requestAttachmentUploadAction,
  verifyAttachmentUploadAction,
} from "../actions";

const user = { id: "a9000000-0000-4000-8000-000000000001" };
const ORGANIZATION_ID = "a9100000-0000-4000-8000-000000000001";
const ATTACHMENT_ID = "a9200000-0000-4000-8000-000000000001";
const EXISTING_ID = "a9300000-0000-4000-8000-000000000001";
const claims = { sub: user.id, claims: { sub: user.id } };
const cookieStore = { marker: "cookies" };
const userClient = { marker: "user-scoped-client" };

const resolvedOrganization = {
  organization: { id: ORGANIZATION_ID, name: "Northwind", slug: "northwind" },
  membership: { role: "customer" as const, status: "active" as const },
  requestedSlug: "northwind",
};

const upload = {
  bucket: "attachments",
  path: ATTACHMENT_ID,
  token: "token",
  signedUrl: "http://localhost/storage/sign/attachments/token",
};

const summary = {
  id: ATTACHMENT_ID,
  originalFilename: "note.txt",
  contentType: "text/plain" as const,
  sizeBytes: 12,
};

const NOTICES = {
  type: "This file type is not supported. Use PNG, JPEG, WebP, GIF, PDF, TXT, CSV or MD.",
  size: "Each file must be 10 MB or smaller.",
  "too-many": "You can add up to 5 files per message.",
  "total-size": "Files on one message can total 25 MB at most.",
  signature: "This file's contents do not match its type.",
  quota:
    "The organisation has reached its 500 MB storage limit. You can send without this file.",
  upload: "The file could not be uploaded. Try again.",
  remove: "The file could not be removed. Try again.",
  session: "Your session has expired. Sign in again and try again.",
} as const;

function validFile(overrides: Record<string, unknown> = {}) {
  return {
    originalFilename: "note.txt",
    contentType: "text/plain",
    sizeBytes: 12,
    existingAttachmentIds: [EXISTING_ID],
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireUser.mockResolvedValue(user);
  mocks.resolveOrganizationForClaims.mockResolvedValue(resolvedOrganization);
  mocks.cookies.mockResolvedValue(cookieStore);
  mocks.createServerSupabaseClient.mockReturnValue(userClient);
  mocks.mintUploadTarget.mockImplementation(async (_client, path) => ({
    ...upload,
    path,
  }));
  mocks.createAttachmentUpload.mockResolvedValue({
    attachmentId: ATTACHMENT_ID,
    upload,
  });
  mocks.verifyAttachmentUpload.mockResolvedValue(summary);
  mocks.removeAttachmentUpload.mockResolvedValue(undefined);
});

describe("requestAttachmentUploadAction", () => {
  it("resolves the organisation, injects the user-scoped mint once and returns the upload target", async () => {
    const state = await requestAttachmentUploadAction({
      orgSlug: "northwind",
      organizationId: "a9100000-0000-4000-8000-000000000099",
      file: validFile({ originalFilename: "  note.txt  " }),
    } as never);

    expect(state).toEqual({
      status: "upload",
      attachmentId: ATTACHMENT_ID,
      upload,
    });
    expect(mocks.requireUser).toHaveBeenCalledTimes(1);
    expect(mocks.resolveOrganizationForClaims).toHaveBeenCalledWith(
      claims,
      "northwind",
    );
    expect(mocks.createAttachmentUpload).toHaveBeenCalledTimes(1);
    const [callClaims, callOrg, callInput, callDeps] =
      mocks.createAttachmentUpload.mock.calls[0];
    expect(callClaims).toEqual(claims);
    expect(callOrg).toBe(ORGANIZATION_ID);
    expect(callInput).toEqual({
      originalFilename: "note.txt",
      contentType: "text/plain",
      sizeBytes: 12,
      existingAttachmentIds: [EXISTING_ID],
    });
    expect(callDeps.mintUpload).toBeTypeOf("function");
    expect(mocks.cookies).toHaveBeenCalledTimes(1);
    expect(mocks.createServerSupabaseClient).toHaveBeenCalledWith(cookieStore);
    await expect(callDeps.mintUpload("path-1")).resolves.toEqual({
      ...upload,
      path: "path-1",
    });
    expect(mocks.mintUploadTarget).toHaveBeenCalledWith(userClient, "path-1");
  });

  it("parses malformed input before authenticating and maps rejection before any mint", async () => {
    for (const input of [
      null,
      {},
      {
        orgSlug: "northwind",
        file: { ...validFile(), existingAttachmentIds: ["not-a-uuid"] },
      },
      {
        orgSlug: "northwind",
        file: { ...validFile(), existingAttachmentIds: "not-an-array" },
      },
    ]) {
      const state = await requestAttachmentUploadAction(input as never);
      expect(state).toMatchObject({ status: "error", code: "failed" });
      expect(state).toMatchObject({ notice: NOTICES.upload });
    }
    expect(mocks.requireUser).not.toHaveBeenCalled();
    expect(mocks.createAttachmentUpload).not.toHaveBeenCalled();
    expect(mocks.mintUploadTarget).not.toHaveBeenCalled();

    const disallowed = await requestAttachmentUploadAction({
      orgSlug: "northwind",
      file: validFile({ contentType: "application/zip" }),
    });
    expect(disallowed).toEqual({
      status: "error",
      code: "rejected",
      reason: "type",
      notice: NOTICES.type,
    });
    expect(mocks.requireUser).not.toHaveBeenCalled();
    expect(mocks.createAttachmentUpload).not.toHaveBeenCalled();
    expect(mocks.mintUploadTarget).not.toHaveBeenCalled();
  });

  it("maps more than five existing attachment ids to too-many before auth", async () => {
    const six = Array.from(
      { length: 6 },
      (_, index) => `a9300000-0000-4000-8000-00000000000${index + 1}`,
    );
    const state = await requestAttachmentUploadAction({
      orgSlug: "northwind",
      file: validFile({ existingAttachmentIds: six }),
    });
    expect(state).toEqual({
      status: "error",
      code: "rejected",
      reason: "too-many",
      notice: NOTICES["too-many"],
    });
    expect(mocks.requireUser).not.toHaveBeenCalled();
    expect(mocks.createAttachmentUpload).not.toHaveBeenCalled();
    expect(mocks.mintUploadTarget).not.toHaveBeenCalled();

    const malformed = await requestAttachmentUploadAction({
      orgSlug: "northwind",
      file: validFile({
        existingAttachmentIds: [...six.slice(0, 5), "not-a-uuid"],
      }),
    });
    expect(malformed).toEqual({
      status: "error",
      code: "failed",
      notice: NOTICES.upload,
    });
    expect(mocks.requireUser).not.toHaveBeenCalled();
    expect(mocks.createAttachmentUpload).not.toHaveBeenCalled();
  });

  it("maps every copy-contract notice and code", async () => {
    const reasons = [
      "type",
      "size",
      "too-many",
      "total-size",
      "signature",
    ] as const;
    for (const reason of reasons) {
      mocks.createAttachmentUpload.mockRejectedValueOnce(
        new AttachmentRejectedError(reason),
      );
      expect(
        await requestAttachmentUploadAction({
          orgSlug: "northwind",
          file: validFile(),
        }),
      ).toEqual({
        status: "error",
        code: "rejected",
        reason,
        notice: NOTICES[reason],
      });
    }

    mocks.createAttachmentUpload.mockRejectedValueOnce(
      new QuotaExceededError(),
    );
    expect(
      await requestAttachmentUploadAction({
        orgSlug: "northwind",
        file: validFile(),
      }),
    ).toEqual({ status: "error", code: "quota", notice: NOTICES.quota });

    mocks.createAttachmentUpload.mockRejectedValueOnce(
      new UnauthenticatedError(),
    );
    expect(
      await requestAttachmentUploadAction({
        orgSlug: "northwind",
        file: validFile(),
      }),
    ).toEqual({
      status: "error",
      code: "unauthenticated",
      notice: NOTICES.session,
    });

    mocks.createAttachmentUpload.mockRejectedValueOnce(new ForbiddenError());
    expect(
      await requestAttachmentUploadAction({
        orgSlug: "northwind",
        file: validFile(),
      }),
    ).toEqual({
      status: "error",
      code: "forbidden",
      notice: NOTICES.upload,
    });

    mocks.createAttachmentUpload.mockRejectedValueOnce(new NotFoundError());
    expect(
      await requestAttachmentUploadAction({
        orgSlug: "northwind",
        file: validFile(),
      }),
    ).toEqual({ status: "error", code: "failed", notice: NOTICES.upload });

    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("rejects unresolved or suspended membership as forbidden", async () => {
    mocks.resolveOrganizationForClaims.mockResolvedValueOnce(null);
    expect(
      await requestAttachmentUploadAction({
        orgSlug: "northwind",
        file: validFile(),
      }),
    ).toEqual({ status: "error", code: "forbidden", notice: NOTICES.upload });

    mocks.resolveOrganizationForClaims.mockResolvedValueOnce({
      ...resolvedOrganization,
      membership: { role: "customer", status: "suspended" },
    });
    expect(
      await requestAttachmentUploadAction({
        orgSlug: "northwind",
        file: validFile(),
      }),
    ).toEqual({ status: "error", code: "forbidden", notice: NOTICES.upload });
    expect(mocks.createAttachmentUpload).not.toHaveBeenCalled();
    expect(mocks.cookies).not.toHaveBeenCalled();
  });
});

describe("verifyAttachmentUploadAction", () => {
  it("returns the uploaded summary and maps errors without revalidating", async () => {
    expect(
      await verifyAttachmentUploadAction({
        orgSlug: "northwind",
        attachmentId: ATTACHMENT_ID,
      }),
    ).toEqual({ status: "uploaded", attachment: summary });
    expect(mocks.verifyAttachmentUpload).toHaveBeenCalledWith(
      claims,
      ORGANIZATION_ID,
      ATTACHMENT_ID,
    );

    mocks.verifyAttachmentUpload.mockRejectedValueOnce(
      new AttachmentRejectedError("signature"),
    );
    expect(
      await verifyAttachmentUploadAction({
        orgSlug: "northwind",
        attachmentId: ATTACHMENT_ID,
      }),
    ).toEqual({
      status: "error",
      code: "rejected",
      reason: "signature",
      notice: NOTICES.signature,
    });

    mocks.verifyAttachmentUpload.mockRejectedValueOnce(
      new AttachmentRejectedError("size"),
    );
    expect(
      await verifyAttachmentUploadAction({
        orgSlug: "northwind",
        attachmentId: ATTACHMENT_ID,
      }),
    ).toEqual({
      status: "error",
      code: "rejected",
      reason: "size",
      notice: NOTICES.size,
    });

    mocks.verifyAttachmentUpload.mockRejectedValueOnce(
      new UnauthenticatedError(),
    );
    expect(
      await verifyAttachmentUploadAction({
        orgSlug: "northwind",
        attachmentId: ATTACHMENT_ID,
      }),
    ).toEqual({
      status: "error",
      code: "unauthenticated",
      notice: NOTICES.session,
    });

    mocks.verifyAttachmentUpload.mockRejectedValueOnce(new ForbiddenError());
    expect(
      await verifyAttachmentUploadAction({
        orgSlug: "northwind",
        attachmentId: ATTACHMENT_ID,
      }),
    ).toEqual({ status: "error", code: "forbidden", notice: NOTICES.upload });

    mocks.verifyAttachmentUpload.mockRejectedValueOnce(new NotFoundError());
    expect(
      await verifyAttachmentUploadAction({
        orgSlug: "northwind",
        attachmentId: ATTACHMENT_ID,
      }),
    ).toEqual({ status: "error", code: "not-found", notice: NOTICES.upload });

    mocks.verifyAttachmentUpload.mockRejectedValueOnce(new Error("boom"));
    expect(
      await verifyAttachmentUploadAction({
        orgSlug: "northwind",
        attachmentId: ATTACHMENT_ID,
      }),
    ).toEqual({ status: "error", code: "failed", notice: NOTICES.upload });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("parses malformed input before auth", async () => {
    for (const input of [
      null,
      {},
      { orgSlug: "northwind", attachmentId: "not-a-uuid" },
    ]) {
      expect(await verifyAttachmentUploadAction(input as never)).toMatchObject({
        status: "error",
        code: "failed",
        notice: NOTICES.upload,
      });
    }
    expect(mocks.requireUser).not.toHaveBeenCalled();
    expect(mocks.verifyAttachmentUpload).not.toHaveBeenCalled();
  });
});

describe("removeAttachmentUploadAction", () => {
  it("removes and maps errors without revalidating", async () => {
    expect(
      await removeAttachmentUploadAction({
        orgSlug: "northwind",
        attachmentId: ATTACHMENT_ID,
      }),
    ).toEqual({ status: "removed" });
    expect(mocks.removeAttachmentUpload).toHaveBeenCalledWith(
      claims,
      ORGANIZATION_ID,
      ATTACHMENT_ID,
    );

    mocks.removeAttachmentUpload.mockRejectedValueOnce(
      new UnauthenticatedError(),
    );
    expect(
      await removeAttachmentUploadAction({
        orgSlug: "northwind",
        attachmentId: ATTACHMENT_ID,
      }),
    ).toEqual({
      status: "error",
      code: "unauthenticated",
      notice: NOTICES.session,
    });

    mocks.removeAttachmentUpload.mockRejectedValueOnce(new ForbiddenError());
    expect(
      await removeAttachmentUploadAction({
        orgSlug: "northwind",
        attachmentId: ATTACHMENT_ID,
      }),
    ).toEqual({ status: "error", code: "forbidden", notice: NOTICES.remove });

    mocks.removeAttachmentUpload.mockRejectedValueOnce(new NotFoundError());
    expect(
      await removeAttachmentUploadAction({
        orgSlug: "northwind",
        attachmentId: ATTACHMENT_ID,
      }),
    ).toEqual({ status: "error", code: "not-found", notice: NOTICES.remove });

    mocks.removeAttachmentUpload.mockRejectedValueOnce(new Error("boom"));
    expect(
      await removeAttachmentUploadAction({
        orgSlug: "northwind",
        attachmentId: ATTACHMENT_ID,
      }),
    ).toEqual({ status: "error", code: "failed", notice: NOTICES.remove });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("parses malformed input before auth", async () => {
    for (const input of [
      null,
      {},
      { orgSlug: "northwind", attachmentId: "not-a-uuid" },
    ]) {
      expect(await removeAttachmentUploadAction(input as never)).toEqual({
        status: "error",
        code: "failed",
        notice: NOTICES.remove,
      });
    }
    expect(mocks.requireUser).not.toHaveBeenCalled();
    expect(mocks.removeAttachmentUpload).not.toHaveBeenCalled();
  });
});
