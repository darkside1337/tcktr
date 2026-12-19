import { describe, expect, it } from "vitest";
import { isRequestsCurrent } from "../../components/shared/customer-requests-link";

describe("isRequestsCurrent", () => {
  const slug = "acme";

  it("marks My requests current only on the exact list path", () => {
    expect(isRequestsCurrent("/o/acme/tickets", slug)).toBe(true);
    expect(isRequestsCurrent("/o/acme/tickets/1", slug)).toBe(false);
    expect(isRequestsCurrent("/o/acme/tickets/new", slug)).toBe(false);
    expect(isRequestsCurrent("/o/acme/settings", slug)).toBe(false);
    expect(isRequestsCurrent("/o/other/tickets", slug)).toBe(false);
    expect(isRequestsCurrent(null, slug)).toBe(false);
  });
});
