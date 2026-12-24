import { describe, expect, it } from "vitest";
import {
  hasAnyPanelUploading,
  shouldHoldReplySend,
} from "../components/reply-composer-live";

describe("reply composer upload guards", () => {
  it("holds send while an inactive panel upload is still in flight", () => {
    expect(hasAnyPanelUploading({ public: false, internal: true })).toBe(true);
    expect(
      shouldHoldReplySend({
        conflict: false,
        publicUploading: false,
        internalUploading: true,
      }),
    ).toBe(true);
  });

  it("does not hold send for finished upload rows (tab switching stays allowed; per-panel rows persist in UI state)", () => {
    // Finished rows must not block send; they belong to their panel and are
    // submitted/cleared only when that panel sends.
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

  it("holds send on conflict", () => {
    expect(
      shouldHoldReplySend({
        conflict: true,
        publicUploading: false,
        internalUploading: false,
      }),
    ).toBe(true);
  });
});
