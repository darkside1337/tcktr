import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const queryMocks = vi.hoisted(() => ({
  getStaffTicketDetail: vi.fn(),
  listThreadMessages: vi.fn(),
  listTicketEvents: vi.fn(),
}));

vi.mock("@/features/tickets/queries", () => ({
  getStaffTicketDetail: queryMocks.getStaffTicketDetail,
}));
vi.mock("@/features/conversations/queries", () => ({
  listThreadMessages: queryMocks.listThreadMessages,
}));
vi.mock("@/features/audit/queries", () => ({
  listTicketEvents: queryMocks.listTicketEvents,
}));

import {
  deriveCustomerGuideStep,
  deriveOwnerEvidence,
  deriveStaffGuideChecklist,
  deriveStaffGuideStep,
  hasOwnerMissionEvidence,
  type GuideEvent,
  type GuidePublicMessage,
  type GuideThreadMessage,
} from "@/features/demo/components/guide-state";
import {
  Step1Guide,
  Step2Guide,
  Step3Reveal,
  Step4Guide,
} from "@/features/demo/components/guide-panels";
import { loadOwnerMissionEvidence } from "@/features/demo/components/owner-guide";

const mayaSeed: GuidePublicMessage = {
  author: { displayName: "Maya Chen", isDeleted: false },
};
const mayaReply: GuidePublicMessage = {
  author: { displayName: "Maya Chen", isDeleted: false },
};
const jordanSeed: GuidePublicMessage = {
  author: { displayName: "Jordan Blake", isDeleted: false },
};
const jordanReply: GuidePublicMessage = {
  author: { displayName: "Jordan Blake", isDeleted: false },
};
const jordanNote: GuideThreadMessage = {
  visibility: "internal",
  author: { displayName: "Jordan Blake", isDeleted: false },
};
const threadSeed: GuideThreadMessage[] = [
  { ...mayaSeed, visibility: "public" },
  { ...jordanSeed, visibility: "public" },
];
const threadComplete: GuideThreadMessage[] = [
  ...threadSeed,
  { ...mayaReply, visibility: "public" },
  { ...jordanReply, visibility: "public" },
  jordanNote,
];
const assignmentEvent: GuideEvent = {
  eventType: "ticket.assigned",
  actor: { kind: "user", name: "Jordan Blake" },
  assigneeNames: {
    from: null,
    to: { kind: "user", name: "Jordan Blake" },
  },
};
const seedEvents: GuideEvent[] = [
  {
    eventType: "ticket.created",
    actor: { kind: "user", name: "Maya Chen" },
    assigneeNames: { from: null, to: null },
  },
];

beforeEach(() => {
  vi.clearAllMocks();
});

describe("guide state derivation", () => {
  it("derives customer step 1 after Maya's reply and step 3 after Jordan's public reply", () => {
    expect(deriveCustomerGuideStep([mayaSeed, jordanSeed])).toBeNull();
    expect(deriveCustomerGuideStep([mayaSeed, jordanSeed, mayaReply])).toBe(
      "step1",
    );
    expect(
      deriveCustomerGuideStep([mayaSeed, jordanSeed, mayaReply, jordanReply]),
    ).toBe("step3");
  });

  it("derives the staff checklist and step 2 from real assignment/message rows", () => {
    expect(
      deriveStaffGuideChecklist(threadComplete, [
        assignmentEvent,
        ...seedEvents,
      ]),
    ).toEqual({
      assignedSelf: true,
      repliedPublicly: true,
      addedInternalNote: true,
    });
    expect(
      deriveStaffGuideStep(threadComplete, [assignmentEvent, ...seedEvents]),
    ).toBe("step2");
    expect(deriveStaffGuideStep(threadSeed, seedEvents)).toBeNull();
    expect(
      deriveStaffGuideStep(
        [
          ...threadSeed,
          { ...mayaReply, visibility: "public" },
          { ...jordanReply, visibility: "public" },
        ],
        [assignmentEvent],
      ),
    ).toBeNull();
    expect(deriveStaffGuideChecklist(threadComplete, seedEvents)).toMatchObject(
      { assignedSelf: false },
    );
  });

  it("derives owner mission evidence from the same real rows", () => {
    expect(deriveOwnerEvidence(threadComplete, [assignmentEvent])).toEqual({
      history: true,
      conversation: true,
      note: true,
    });
    expect(hasOwnerMissionEvidence(threadComplete, [assignmentEvent])).toBe(
      true,
    );
    expect(hasOwnerMissionEvidence(threadSeed, seedEvents)).toBe(false);
  });

  it("loads owner evidence through the real ticket/thread/event queries", async () => {
    queryMocks.getStaffTicketDetail.mockResolvedValue({
      id: "ticket-1",
      number: 1046,
    });
    queryMocks.listThreadMessages.mockResolvedValue({
      messages: threadComplete,
      hasMore: false,
      nextCursor: null,
    });
    queryMocks.listTicketEvents.mockResolvedValue([
      assignmentEvent,
      ...seedEvents,
    ]);

    await expect(
      loadOwnerMissionEvidence({ sub: "priya", claims: {} }, "org-1"),
    ).resolves.toBe(true);
    expect(queryMocks.getStaffTicketDetail).toHaveBeenCalledWith(
      { sub: "priya", claims: {} },
      "org-1",
      1046,
    );

    queryMocks.getStaffTicketDetail.mockResolvedValue(null);
    await expect(
      loadOwnerMissionEvidence({ sub: "priya", claims: {} }, "org-1"),
    ).resolves.toBe(false);

    queryMocks.getStaffTicketDetail.mockRejectedValue(new Error("boom"));
    await expect(
      loadOwnerMissionEvidence({ sub: "priya", claims: {} }, "org-1"),
    ).resolves.toBe(false);
  });
});

describe("guided mission panels", () => {
  const tourFreeHref = "/o/harbour-supply/tickets/1046?tour=free";

  it("renders step 1 with the approved done copy and POST switch to Jordan", () => {
    const html = renderToStaticMarkup(
      <Step1Guide tourFreeHref={tourFreeHref} />,
    );

    expect(html).toContain('data-step="1"');
    expect(html).toContain("Step 1 of 4 · Done");
    expect(html).toMatch(/<h2[^>]*>Maya&#x27;s reply is in<\/h2>/);
    expect(html).toContain(
      "Maya&#x27;s reply is now in the thread. Continue as Jordan to answer as support.",
    );
    expect(html).toMatch(
      /<form[^>]*action="\/api\/demo\/switch"[^>]*method="post"[^>]*>[\s\S]*?<input[^>]*name="persona"[^>]*value="agent"[\s\S]*?<button[^>]*type="submit"[^>]*>Continue as Jordan<\/button>/,
    );
    expect(html).toMatch(
      new RegExp(
        `<a[^>]*href="${tourFreeHref.replace(/\?/g, "\\?")}"[^>]*>Skip tour</a>`,
      ),
    );
    expect(html).toContain("border-control");
  });

  it("renders step 2 with three ticked DoneSteps and POST switch to Maya", () => {
    const html = renderToStaticMarkup(
      <Step2Guide tourFreeHref={tourFreeHref} />,
    );

    expect(html).toContain('data-step="2"');
    expect(html).toContain("Step 2 of 4 · Done");
    expect(html).toMatch(/<h2[^>]*>Jordan&#x27;s reply and note are in<\/h2>/);
    expect(html).toContain(
      "The public reply is on the ticket and the internal note is staff-only. Next, see Maya&#x27;s view.",
    );
    for (const label of [
      "Assigned to yourself",
      "Replied publicly",
      "Added an internal note",
    ]) {
      expect(html).toContain(label);
    }
    expect(
      html.match(/<li[^>]*>[\s\S]*?<svg[^>]*aria-hidden="true"/g),
    ).toHaveLength(3);
    expect(html).toMatch(
      /<form[^>]*action="\/api\/demo\/switch"[^>]*method="post"[^>]*>[\s\S]*?<input[^>]*name="persona"[^>]*value="customer"[\s\S]*?<button[^>]*type="submit"[^>]*>Continue as Maya<\/button>/,
    );
    expect(html).toContain("Skip tour");
  });

  it("renders the RevealCard with approved copy, proof links and Continue as Priya after the explanation", () => {
    const html = renderToStaticMarkup(<Step3Reveal />);

    expect(html).toContain("What just happened · Step 3 of 4");
    expect(html).toMatch(
      /<h2[^>]*>Maya never receives Jordan&#x27;s internal note\.<\/h2>/,
    );
    expect(html).toContain(
      "The note you just saw as Jordan is not hidden on this page. PostgreSQL row-level security did not return it for Maya&#x27;s session, so Maya&#x27;s session never receives it.",
    );
    for (const text of [
      "Visible to Maya",
      "Public replies and status changes",
      "Filtered by row-level security",
      "Internal notes",
      "Not selected for customers",
      "Priority and assignee",
    ]) {
      expect(html).toContain(text);
    }
    expect(html).toContain(
      'href="https://github.com/darkside1337/tcktr/blob/main/features/conversations/tests/queries.integration.test.ts"',
    );
    expect(html).toContain(
      'href="https://github.com/darkside1337/tcktr/blob/main/docs/adr/0006-derived-record-visibility.md"',
    );
    expect(html).toMatch(
      /<form[^>]*action="\/api\/demo\/switch"[^>]*method="post"[^>]*>[\s\S]*?<input[^>]*name="persona"[^>]*value="owner"[\s\S]*?<button[^>]*type="submit"[^>]*>Continue as Priya<\/button>/,
    );
    expect(html).toContain("max-[720px]:w-full");
    expect(html).toContain("border-control");

    const body = html.indexOf("The note you just saw as Jordan");
    const links = html.indexOf("See the RLS policy test");
    const action = html.indexOf("Continue as Priya");
    expect(links).toBeGreaterThan(body);
    expect(action).toBeGreaterThan(links);
  });

  it("renders step 4 evidence rows, Open ticket history and Explore freely using the assignment slug", () => {
    const html = renderToStaticMarkup(
      <Step4Guide assignmentSlug="harbour-supply-xyz" />,
    );

    expect(html).toContain('data-step="4"');
    expect(html).toContain("Step 4 of 4");
    expect(html).toMatch(/<h2[^>]*>Priya sees the whole record<\/h2>/);
    expect(html).toContain(
      "You are Priya, the owner. TCK-1046 now shows the work:",
    );
    const escape = (value: string) =>
      value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    for (const [source, detail] of [
      ["Ticket history", "Jordan Blake assigned the ticket to Jordan Blake"],
      ["Conversation", "Jordan Blake sent a public reply to Maya Chen"],
      ["Internal note", "Jordan Blake added an internal note (staff only)"],
    ]) {
      expect(html).toMatch(
        new RegExp(
          `<li[^>]*>[\\s\\S]*?${escape(source)}[\\s\\S]*?${escape(detail)}[\\s\\S]*?</li>`,
        ),
      );
    }
    expect(html).toContain('href="/o/harbour-supply-xyz/tickets/1046"');
    expect(html).toContain('href="/o/harbour-supply-xyz?tour=free"');
    expect(html).toContain("Open ticket history");
    expect(html).toContain("Explore freely");
    expect(html).not.toContain("/o/harbour-supply/tickets/1046");
  });
});
