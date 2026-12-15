import { describe, expect, it } from "vitest";
import {
  isAttachmentContentType,
  validateAttachmentBatch,
  validateAttachmentFile,
} from "../domain/validation";
import {
  ATTACHMENT_CONTENT_TYPES,
  ATTACHMENT_FILENAME_MAX,
  ATTACHMENT_MAX_FILE_BYTES,
  ATTACHMENT_MAX_FILES_PER_MESSAGE,
  ATTACHMENT_MAX_MESSAGE_BYTES,
} from "../schemas";

const oneMb = 1024 * 1024;

function file(
  overrides: Partial<{
    originalFilename: string;
    contentType: string;
    sizeBytes: number;
  }> = {},
) {
  return {
    originalFilename: "notes.txt",
    contentType: "text/plain",
    sizeBytes: 10,
    ...overrides,
  };
}

describe("attachment content types", () => {
  it("recognises exactly the allowed types", () => {
    for (const type of ATTACHMENT_CONTENT_TYPES) {
      expect(isAttachmentContentType(type)).toBe(true);
    }
    expect(isAttachmentContentType("application/zip")).toBe(false);
    expect(isAttachmentContentType("image/svg+xml")).toBe(false);
    expect(isAttachmentContentType("")).toBe(false);
  });
});

describe("validateAttachmentFile", () => {
  it("accepts every allowed content type with a valid file", () => {
    for (const contentType of ATTACHMENT_CONTENT_TYPES) {
      expect(validateAttachmentFile(file({ contentType }))).toBeNull();
    }
  });

  it("accepts the exact 10 MB boundary and the 255-character filename boundary", () => {
    expect(
      validateAttachmentFile(file({ sizeBytes: ATTACHMENT_MAX_FILE_BYTES })),
    ).toBeNull();
    expect(
      validateAttachmentFile(
        file({ originalFilename: "a".repeat(ATTACHMENT_FILENAME_MAX) }),
      ),
    ).toBeNull();
  });

  it("rejects a disallowed type", () => {
    expect(
      validateAttachmentFile(file({ contentType: "application/zip" })),
    ).toBe("type");
    expect(validateAttachmentFile(file({ contentType: "image/svg+xml" }))).toBe(
      "type",
    );
  });

  it("rejects a file over 10 MB", () => {
    expect(
      validateAttachmentFile(
        file({ sizeBytes: ATTACHMENT_MAX_FILE_BYTES + 1 }),
      ),
    ).toBe("size");
    expect(validateAttachmentFile(file({ sizeBytes: 11 * oneMb }))).toBe(
      "size",
    );
  });

  it("rejects a zero-byte file and non-positive or non-integer sizes as size", () => {
    expect(validateAttachmentFile(file({ sizeBytes: 0 }))).toBe("size");
    expect(validateAttachmentFile(file({ sizeBytes: -1 }))).toBe("size");
    expect(validateAttachmentFile(file({ sizeBytes: 1.5 }))).toBe("size");
    expect(validateAttachmentFile(file({ sizeBytes: Number.NaN }))).toBe(
      "size",
    );
  });

  it("rejects an empty, whitespace-only or overlong filename", () => {
    expect(validateAttachmentFile(file({ originalFilename: "" }))).toBe("type");
    expect(validateAttachmentFile(file({ originalFilename: "   " }))).toBe(
      "type",
    );
    expect(
      validateAttachmentFile(
        file({ originalFilename: "a".repeat(ATTACHMENT_FILENAME_MAX + 1) }),
      ),
    ).toBe("type");
  });

  it("checks type before size", () => {
    expect(
      validateAttachmentFile(
        file({
          contentType: "application/zip",
          sizeBytes: ATTACHMENT_MAX_FILE_BYTES + 1,
        }),
      ),
    ).toBe("type");
  });
});

describe("validateAttachmentBatch", () => {
  const existing = (count: number, sizeBytes: number) =>
    Array.from({ length: count }, () => ({ sizeBytes }));

  it("accepts the fifth file and the exact 25 MB combined boundary", () => {
    expect(
      validateAttachmentBatch(
        existing(ATTACHMENT_MAX_FILES_PER_MESSAGE - 1, 10),
        { contentType: "text/plain", sizeBytes: 10 },
      ),
    ).toBeNull();

    expect(
      validateAttachmentBatch(existing(2, 8 * oneMb), {
        contentType: "text/plain",
        sizeBytes: ATTACHMENT_MAX_MESSAGE_BYTES - 16 * oneMb,
      }),
    ).toBeNull();
  });

  it("rejects a sixth file", () => {
    expect(
      validateAttachmentBatch(existing(ATTACHMENT_MAX_FILES_PER_MESSAGE, 1), {
        contentType: "text/plain",
        sizeBytes: 1,
      }),
    ).toBe("too-many");
  });

  it("rejects a combined size over 25 MB", () => {
    expect(
      validateAttachmentBatch(existing(3, 10 * oneMb), {
        contentType: "text/plain",
        sizeBytes: 1,
      }),
    ).toBe("total-size");
    expect(
      validateAttachmentBatch(existing(2, ATTACHMENT_MAX_MESSAGE_BYTES / 2), {
        contentType: "text/plain",
        sizeBytes: 1,
      }),
    ).toBe("total-size");
  });

  it("checks count before combined size", () => {
    expect(
      validateAttachmentBatch(
        existing(ATTACHMENT_MAX_FILES_PER_MESSAGE, 10 * oneMb),
        {
          contentType: "text/plain",
          sizeBytes: 10 * oneMb,
        },
      ),
    ).toBe("too-many");
  });
});
