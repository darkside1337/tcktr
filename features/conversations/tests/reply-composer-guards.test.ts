import { describe, expect, it } from "vitest";
import {
  hasAnyPanelUploadRows,
  hasAnyPanelUploading,
  shouldHoldReplySend,
} from "../components/reply-composer-live";

describe("reply composer upload guards", () => {
  it("treats an inactive tab upload as held so it cannot be stranded by switching or sending", () => {
    expect(hasAnyPanelUploading({ public: false, internal: true })).toBe(true);
    expect(
      shouldHoldReplySend({
        conflict: false,
        publicUploading: false,
        internalUploading: true,
      }),
    ).toBe(true);
  });

  it("blocks tab switching while either panel has active upload rows/files", () => {
    expect(
      hasAnyPanelUploadRows({
        public: { uploading: false, hasFiles: false },
        internal: { uploading: true, hasFiles: true },
      }),
    ).toBe(true);
    expect(
      hasAnyPanelUploadRows({
        public: { uploading: false, hasFiles: true },
        internal: { uploading: false, hasFiles: false },
      }),
    ).toBe(true);
    expect(
      hasAnyPanelUploadRows({
        public: { uploading: false, hasFiles: false },
        internal: { uploading: false, hasFiles: false },
      }),
    ).toBe(false);
  });

  it("does not hold when no panel is uploading and there is no conflict", () => {
    expect(hasAnyPanelUploading({ public: false, internal: false })).toBe(
      false,
    );
    expect(
      shouldHoldReplySend({
        conflict: false,
        publicUploading: false,
        internalUploading: false,
      }),
    ).toBe(false);
  });
});
