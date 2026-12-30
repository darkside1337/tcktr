import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  AttachmentRejectedError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  QuotaExceededError,
  UnauthenticatedError,
} from "@/lib/observability/errors";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  resolveOrganizationForClaims: vi.fn(),
  createAttachmentUpload: vi.fn(),
  verifyAttachmentUpload: vi.fn(),
  removeAttachmentUpload: vi.fn(),
  revalidatePath: vi.fn(),
  isDemoEnabled: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/demo/config", () => ({
  isDemoEnabled: mocks.isDemoEnabled,
}));
vi.mock("@/lib/auth/server", () => ({
  requireUser: mocks.requireUser,
  requireRealUser: mocks.requireUser,
}));
vi.mock("@/lib/auth/action-session", () => ({
  requireRealActionSession: async () => {
    const user = await mocks.requireUser();
    return { mode: "real", claims: { sub: user.id, claims: { sub: user.id } } };
  },
  requireDemoActionSession: async () => {
    const user = await mocks.requireUser();
    return {
      mode: "demo",
      claims: { sub: user.id, claims: { sub: user.id } },
      assignmentId: "00000000-0000-4000-8000-000000000001",
      organizationId: "00000000-0000-4000-8000-000000000002",
      organizationSlug: "demo-org",
      persona: "owner",
    };
  },
  assertDemoOrganizationSlug: () => {},
  assertDemoOrganizationId: () => {},
}));
vi.mock("@/lib/tenant/resolve-organization", () => ({
  resolveOrganizationForClaims: mocks.resolveOrganizationForClaims,
}));
vi.mock("@/features/attachments/mutations", () => ({
  createAttachmentUpload: mocks.createAttachmentUpload,
  verifyAttachmentUpload: mocks.verifyAttachmentUpload,
  removeAttachmentUpload: mocks.removeAttachmentUpload,
}));

import {
  removeAttachmentUploadAction,
  requestAttachmentUploadAction,
  verifyAttachmentUploadAction,
} from "@/features/attachments/actions";

const user = { id: "a9000000-0000-4000-8000-000000000001" };
const ORGANIZATION_ID = "a9100000-0000-4000-8000-000000000001";
const ATTACHMENT_ID = "a9200000-0000-4000-8000-000000000001";
const EXISTING_ID = "a9300000-0000-4000-8000-000000000001";
const claims = { sub: user.id, claims: { sub: user.id } };

const resolvedOrganization = {
  organization: { id: ORGANIZATION_ID, name: "Northwind", slug: "northwind" },
  membership: { role: "customer" as const, status: "active" as const },
  requestedSlug: "northwind",
};

const upload = {
  bucket: "attachments",
  path: ATTACHMENT_ID,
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
  removeConflict: "This file was already sent and can no longer be removed.",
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
  mocks.isDemoEnabled.mockReturnValue(false);
  mocks.requireUser.mockResolvedValue(user);
  mocks.resolveOrganizationForClaims.mockResolvedValue(resolvedOrganization);
  mocks.createAttachmentUpload.mockResolvedValue({
    attachmentId: ATTACHMENT_ID,
    upload,
    droppedAttachmentIds: [],
  });
  mocks.verifyAttachmentUpload.mockResolvedValue(summary);
  mocks.removeAttachmentUpload.mockResolvedValue(undefined);
});

describe("upload gate", () => {
  it("denies a rejected demo identity at request and verify before any mutation", async () => {
    const { ForbiddenError } = await import("@/lib/observability/errors");
    mocks.requireUser.mockRejectedValue(new ForbiddenError());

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
    expect(
      await verifyAttachmentUploadAction({
        orgSlug: "northwind",
        attachmentId: ATTACHMENT_ID,
      }),
    ).toEqual({
      status: "error",
      code: "forbidden",
      notice: NOTICES.upload,
    });

    expect(mocks.createAttachmentUpload).not.toHaveBeenCalled();
    expect(mocks.verifyAttachmentUpload).not.toHaveBeenCalled();
  });

  it("keeps real uploads working while the demo is enabled", async () => {
    mocks.isDemoEnabled.mockReturnValue(true);

    expect(
      await requestAttachmentUploadAction({
        orgSlug: "northwind",
        file: validFile(),
      }),
    ).toMatchObject({ status: "upload", attachmentId: ATTACHMENT_ID });
    expect(
      await verifyAttachmentUploadAction({
        orgSlug: "northwind",
        attachmentId: ATTACHMENT_ID,
      }),
    ).toEqual({ status: "uploaded", attachment: summary });
    expect(mocks.createAttachmentUpload).toHaveBeenCalledTimes(1);
    expect(mocks.verifyAttachmentUpload).toHaveBeenCalledTimes(1);
  });

  it("leaves normal mode unchanged without a demo flag", async () => {
    mocks.isDemoEnabled.mockReturnValue(false);

    expect(
      await requestAttachmentUploadAction({
        orgSlug: "northwind",
        file: validFile(),
      }),
    ).toMatchObject({ status: "upload", attachmentId: ATTACHMENT_ID });
    expect(
      await verifyAttachmentUploadAction({
        orgSlug: "northwind",
        attachmentId: ATTACHMENT_ID,
      }),
    ).toEqual({ status: "uploaded", attachment: summary });
    expect(mocks.createAttachmentUpload).toHaveBeenCalledTimes(1);
    expect(mocks.verifyAttachmentUpload).toHaveBeenCalledTimes(1);
  });
});

describe("requestAttachmentUploadAction", () => {
  it("resolves the organisation and returns the authenticated upload target", async () => {
    const state = await requestAttachmentUploadAction({
      orgSlug: "northwind",
      organizationId: "a9100000-0000-4000-8000-000000000099",
      file: validFile({ originalFilename: "  note.txt  " }),
    } as never);

    expect(state).toEqual({
      status: "upload",
      attachmentId: ATTACHMENT_ID,
      upload,
      droppedAttachmentIds: [],
    });
    expect(mocks.requireUser).toHaveBeenCalledTimes(1);
    expect(mocks.resolveOrganizationForClaims).toHaveBeenCalledWith(
      claims,
      "northwind",
    );
    expect(mocks.createAttachmentUpload).toHaveBeenCalledTimes(1);
    const [callClaims, callOrg, callInput] =
      mocks.createAttachmentUpload.mock.calls[0];
    expect(callClaims).toEqual(claims);
    expect(callOrg).toBe(ORGANIZATION_ID);
    expect(callInput).toEqual({
      originalFilename: "note.txt",
      contentType: "text/plain",
      sizeBytes: 12,
      existingAttachmentIds: [EXISTING_ID],
    });
  });

  it("passes server-dropped stale attachment ids through the upload result", async () => {
    mocks.createAttachmentUpload.mockResolvedValue({
      attachmentId: ATTACHMENT_ID,
      upload,
      droppedAttachmentIds: [EXISTING_ID],
    });

    const state = await requestAttachmentUploadAction({
      orgSlug: "northwind",
      file: validFile(),
    });

    expect(state).toEqual({
      status: "upload",
      attachmentId: ATTACHMENT_ID,
      upload,
      droppedAttachmentIds: [EXISTING_ID],
    });
  });

  it("parses malformed input before authenticating and maps rejection before any reservation", async () => {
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

  it.each([
    [
      "rejected type",
      new AttachmentRejectedError("type"),
      {
        status: "error",
        code: "rejected",
        reason: "type",
        notice: NOTICES.type,
      },
    ],
    [
      "rejected size",
      new AttachmentRejectedError("size"),
      {
        status: "error",
        code: "rejected",
        reason: "size",
        notice: NOTICES.size,
      },
    ],
    [
      "rejected too-many",
      new AttachmentRejectedError("too-many"),
      {
        status: "error",
        code: "rejected",
        reason: "too-many",
        notice: NOTICES["too-many"],
      },
    ],
    [
      "rejected total-size",
      new AttachmentRejectedError("total-size"),
      {
        status: "error",
        code: "rejected",
        reason: "total-size",
        notice: NOTICES["total-size"],
      },
    ],
    [
      "rejected signature",
      new AttachmentRejectedError("signature"),
      {
        status: "error",
        code: "rejected",
        reason: "signature",
        notice: NOTICES.signature,
      },
    ],
    [
      "quota",
      new QuotaExceededError(),
      { status: "error", code: "quota", notice: NOTICES.quota },
    ],
    [
      "unauthenticated",
      new UnauthenticatedError(),
      {
        status: "error",
        code: "unauthenticated",
        notice: NOTICES.session,
      },
    ],
    [
      "forbidden",
      new ForbiddenError(),
      { status: "error", code: "forbidden", notice: NOTICES.upload },
    ],
    [
      "not-found",
      new NotFoundError(),
      { status: "error", code: "failed", notice: NOTICES.upload },
    ],
  ] as const)(
    "maps every copy-contract notice and code: %s",
    async (_label, error, expected) => {
      mocks.createAttachmentUpload.mockRejectedValue(error);
      expect(
        await requestAttachmentUploadAction({
          orgSlug: "northwind",
          file: validFile(),
        }),
      ).toEqual(expected);
      expect(mocks.revalidatePath).not.toHaveBeenCalled();
    },
  );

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
  });
});

describe("verifyAttachmentUploadAction", () => {
  it("returns the uploaded summary without revalidating", async () => {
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
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it.each([
    [
      "rejected signature",
      new AttachmentRejectedError("signature"),
      {
        status: "error",
        code: "rejected",
        reason: "signature",
        notice: NOTICES.signature,
      },
    ],
    [
      "rejected size",
      new AttachmentRejectedError("size"),
      {
        status: "error",
        code: "rejected",
        reason: "size",
        notice: NOTICES.size,
      },
    ],
    [
      "unauthenticated",
      new UnauthenticatedError(),
      {
        status: "error",
        code: "unauthenticated",
        notice: NOTICES.session,
      },
    ],
    [
      "forbidden",
      new ForbiddenError(),
      { status: "error", code: "forbidden", notice: NOTICES.upload },
    ],
    [
      "not-found",
      new NotFoundError(),
      { status: "error", code: "not-found", notice: NOTICES.upload },
    ],
    [
      "unknown failure",
      new Error("boom"),
      { status: "error", code: "failed", notice: NOTICES.upload },
    ],
  ] as const)(
    "maps errors without revalidating: %s",
    async (_label, error, expected) => {
      mocks.verifyAttachmentUpload.mockRejectedValue(error);
      expect(
        await verifyAttachmentUploadAction({
          orgSlug: "northwind",
          attachmentId: ATTACHMENT_ID,
        }),
      ).toEqual(expected);
      expect(mocks.revalidatePath).not.toHaveBeenCalled();
    },
  );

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
  it("removes without revalidating", async () => {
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
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it.each([
    [
      "unauthenticated",
      new UnauthenticatedError(),
      {
        status: "error",
        code: "unauthenticated",
        notice: NOTICES.session,
      },
    ],
    [
      "forbidden",
      new ForbiddenError(),
      { status: "error", code: "forbidden", notice: NOTICES.remove },
    ],
    [
      "not-found",
      new NotFoundError(),
      { status: "error", code: "not-found", notice: NOTICES.remove },
    ],
    [
      "conflict",
      new ConflictError(),
      {
        status: "error",
        code: "conflict",
        notice: NOTICES.removeConflict,
      },
    ],
    [
      "unknown failure",
      new Error("boom"),
      { status: "error", code: "failed", notice: NOTICES.remove },
    ],
  ] as const)(
    "maps errors without revalidating: %s",
    async (_label, error, expected) => {
      mocks.removeAttachmentUpload.mockRejectedValue(error);
      expect(
        await removeAttachmentUploadAction({
          orgSlug: "northwind",
          attachmentId: ATTACHMENT_ID,
        }),
      ).toEqual(expected);
      expect(mocks.revalidatePath).not.toHaveBeenCalled();
    },
  );

  it("regression: coded remove conflicts still map to the already-sent notice", async () => {
    for (const error of [
      new ConflictError({ code: "already_sent" }),
      new ConflictError({ code: "state_changed" }),
    ]) {
      mocks.removeAttachmentUpload.mockRejectedValueOnce(error);
      expect(
        await removeAttachmentUploadAction({
          orgSlug: "northwind",
          attachmentId: ATTACHMENT_ID,
        }),
      ).toEqual({
        status: "error",
        code: "conflict",
        notice: NOTICES.removeConflict,
      });
    }
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("maps coded removal storage failure to the remove-failed response", async () => {
    mocks.removeAttachmentUpload.mockRejectedValue(
      new ConflictError({ code: "removal_failed" }),
    );
    expect(
      await removeAttachmentUploadAction({
        orgSlug: "northwind",
        attachmentId: ATTACHMENT_ID,
      }),
    ).toEqual({
      status: "error",
      code: "failed",
      notice: NOTICES.remove,
    });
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
