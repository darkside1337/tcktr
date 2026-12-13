import { describe, expect, it } from "vitest";
import { trapTabTarget } from "../../components/ui/focus-trap";

describe("trapTabTarget", () => {
  it("wraps Tab from the last control to the first", () => {
    expect(
      trapTabTarget({ key: "Tab", shiftKey: false, currentIndex: 2, count: 3 }),
    ).toBe(0);
  });

  it("wraps Shift+Tab from the first control to the last", () => {
    expect(
      trapTabTarget({ key: "Tab", shiftKey: true, currentIndex: 0, count: 3 }),
    ).toBe(2);
  });

  it("leaves Tab inside the dialog alone", () => {
    expect(
      trapTabTarget({ key: "Tab", shiftKey: false, currentIndex: 0, count: 3 }),
    ).toBeNull();
    expect(
      trapTabTarget({ key: "Tab", shiftKey: true, currentIndex: 2, count: 3 }),
    ).toBeNull();
  });

  it("recovers when focus has left the dialog", () => {
    expect(
      trapTabTarget({
        key: "Tab",
        shiftKey: false,
        currentIndex: -1,
        count: 3,
      }),
    ).toBe(0);
    expect(
      trapTabTarget({ key: "Tab", shiftKey: true, currentIndex: -1, count: 3 }),
    ).toBe(2);
  });

  it("ignores keys other than Tab and empty dialogs", () => {
    expect(
      trapTabTarget({
        key: "Enter",
        shiftKey: false,
        currentIndex: 2,
        count: 3,
      }),
    ).toBeNull();
    expect(
      trapTabTarget({ key: "Tab", shiftKey: false, currentIndex: 0, count: 0 }),
    ).toBeNull();
  });
});
