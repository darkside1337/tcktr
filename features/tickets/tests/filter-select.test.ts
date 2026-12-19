import { afterEach, describe, expect, it, vi } from "vitest";
import {
  readQueueFilterForm,
  readRequestFilterForm,
  submitFilters,
} from "@/features/tickets/components/filter-select";

const ASSIGNEE = "11111111-1111-4111-8111-111111111111";

function form(entries: [string, string][]): FormData {
  const data = new FormData();
  for (const [key, value] of entries) data.append(key, value);
  return data;
}

// The submit helper builds a real FormData from the form element; Node has no
// DOM form, so this test supplies a minimal stand-in.
class FakeFormData {
  private readonly values: Map<string, string>;

  constructor(source?: { values?: Record<string, string> }) {
    this.values = new Map(Object.entries(source?.values ?? {}));
  }

  get(key: string): string | null {
    return this.values.get(key) ?? null;
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("submitFilters", () => {
  it("intercepts the native GET and navigates to page 1 of the canonical URL", () => {
    vi.stubGlobal("FormData", FakeFormData);

    const preventDefault = vi.fn();
    const navigate = vi.fn();
    const event = {
      preventDefault,
      currentTarget: {
        values: {
          q: "  invoice  ",
          status: "open",
          priority: "",
          assignee: "",
          page: "4",
        },
      },
    };

    submitFilters(
      event as unknown as Parameters<typeof submitFilters>[0],
      "acme",
      readQueueFilterForm,
      navigate,
    );

    expect(preventDefault).toHaveBeenCalledOnce();
    expect(navigate).toHaveBeenCalledWith(
      "/o/acme/tickets?q=invoice&status=open",
    );
  });
});

describe("queue filter form", () => {
  it("maps missing controls to empty values and no filters", () => {
    expect(readQueueFilterForm(new FormData())).toEqual({
      q: "",
      status: undefined,
      priority: undefined,
      assignee: undefined,
    });
  });

  it("keeps single values and trims the search term", () => {
    expect(
      readQueueFilterForm(
        form([
          ["q", "  invoice  "],
          ["status", "in_progress"],
          ["priority", "urgent"],
          ["assignee", ASSIGNEE],
        ]),
      ),
    ).toEqual({
      q: "invoice",
      status: "in_progress",
      priority: "urgent",
      assignee: ASSIGNEE,
    });
  });

  it("treats the All choices, blank values and a page control as absent", () => {
    expect(
      readQueueFilterForm(
        form([
          ["q", "   "],
          ["status", ""],
          ["priority", ""],
          ["assignee", ""],
          ["page", "4"],
        ]),
      ),
    ).toEqual({
      q: "",
      status: undefined,
      priority: undefined,
      assignee: undefined,
    });
  });

  it("reads a repeated name as its first value", () => {
    const data = new FormData();
    data.append("status", "open");
    data.append("status", "closed");

    expect(readQueueFilterForm(data).status).toBe("open");
  });
});

describe("request filter form", () => {
  it("reads only the search term and status the customer toolbar exposes", () => {
    expect(
      readRequestFilterForm(
        form([
          ["q", " invoice "],
          ["status", "resolved"],
          ["priority", "urgent"],
          ["assignee", ASSIGNEE],
        ]),
      ),
    ).toEqual({ q: "invoice", status: "resolved" });
  });

  it("maps missing and All values to no filter", () => {
    expect(readRequestFilterForm(new FormData())).toEqual({
      q: "",
      status: undefined,
    });
    expect(
      readRequestFilterForm(
        form([
          ["q", ""],
          ["status", ""],
        ]),
      ),
    ).toEqual({ q: "", status: undefined });
  });
});
