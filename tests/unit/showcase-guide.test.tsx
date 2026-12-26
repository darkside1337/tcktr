import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  locale: "en-GB" as "en-GB" | "ar-u-ca-gregory-nu-latn",
}));

vi.mock("next-intl", async () => {
  const { createTestTranslator } = await import("@/tests/support/i18n");
  return {
    useLocale: () => mocks.locale,
    useTranslations: (namespace?: string) => {
      const t = createTestTranslator(mocks.locale);
      return namespace
        ? (key: string, values?: Record<string, unknown>) =>
            t(`${namespace}.${key}` as never, values as never)
        : t;
    },
  };
});

vi.mock("@/features/demo/server/tour-actions", () => ({
  setDemoTourModeAction: vi.fn(),
}));

import {
  PreGuide,
  RecoveryPanel,
  Step1Guide,
  Step2Guide,
  Step3Reveal,
  Step4Guide,
  TOUR_REPLY_ANCHOR_ID,
} from "@/features/demo/components/guide-panels";
import type {
  OffScriptReason,
  OwnerEvidence,
  StaffGuideChecklist,
} from "@/features/demo/components/guide-state";

const ALL_PRESENT: OwnerEvidence = {
  history: "present",
  conversation: "present",
  note: "present",
};
const MISSING_NOTE: OwnerEvidence = {
  history: "present",
  conversation: "present",
  note: "missing",
};

function buttonFor(html: string, text: string): string {
  const escaped = text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return html.match(new RegExp(`<button[^>]*>${escaped}</button>`))?.[0] ?? "";
}

function isDisabled(buttonHtml: string): boolean {
  return /<button[^>]*\sdisabled(?:=""|="disabled")?(?=[\s>])/.test(buttonHtml);
}

function statusRegion(html: string): string {
  return html.match(/<p[^>]*role="status"[^>]*>[\s\S]*?<\/p>/)?.[0] ?? "";
}

describe("guided mission panels", () => {
  it("exports the tour reply anchor id for the customer composer", () => {
    expect(TOUR_REPLY_ANCHOR_ID).toBe("tour-reply");
  });

  it("renders the PRE guide with the quiet composer anchor, skip and polite status", () => {
    const html = renderToStaticMarkup(<PreGuide />);

    expect(html).toContain('data-step="1"');
    expect(html).toContain("Step 1 of 4 · Your turn");
    expect(html).toMatch(/<h2[^>]*>Your turn<\/h2>/);
    expect(html).toContain(
      "You are Maya, the customer. Reply to Jordan&#x27;s update in the composer below.",
    );
    expect(html).toMatch(/<a[^>]*href="#tour-reply"[^>]*>Reply below<\/a>/);
    expect(buttonFor(html, "Skip tour")).toContain('type="button"');
    expect(buttonFor(html, "Skip tour")).toContain("min-h-11");
    expect(html).not.toContain('href="/api/demo/switch"');
    const status = statusRegion(html);
    expect(status).toContain("Step 1 of 4 · Your turn. Your turn");
  });

  it("renders step 1 with the done copy, quiet skip and mission POST switch to Jordan", () => {
    const html = renderToStaticMarkup(<Step1Guide />);

    expect(html).toContain('data-step="1"');
    expect(html).toContain("Step 1 of 4 · Done");
    expect(html).toMatch(/<h2[^>]*>Maya&#x27;s reply is in<\/h2>/);
    expect(html).toContain(
      "Maya&#x27;s reply is now in the thread. Continue as Jordan to answer as support.",
    );
    expect(html).toMatch(
      /<form[^>]*action="\/api\/demo\/switch"[^>]*method="post"[^>]*>[\s\S]*?<input[^>]*name="persona"[^>]*value="agent"[\s\S]*?<input[^>]*name="intent"[^>]*value="mission"[\s\S]*?<button[^>]*type="submit"[^>]*>Continue as Jordan<\/button>/,
    );
    expect(buttonFor(html, "Skip tour")).toContain('type="button"');
    expect(statusRegion(html)).toContain(
      "Step 1 of 4 · Done. Maya&#x27;s reply is in",
    );
  });

  it("renders step 2 blocked by Maya with waiting status and an enabled switch to Maya", () => {
    const checklist: StaffGuideChecklist = {
      assignedSelf: false,
      repliedPublicly: false,
      addedInternalNote: false,
    };
    const html = renderToStaticMarkup(
      <Step2Guide checklist={checklist} blockedByMaya />,
    );

    expect(html).toContain('data-step="2"');
    expect(html).toContain("Step 2 of 4");
    expect(html).toMatch(/<h2[^>]*>Maya needs to reply first<\/h2>/);
    expect(html).toContain(
      "Maya hasn&#x27;t replied to the tour yet. Switch to Maya to send the reply, then come back as Jordan.",
    );
    expect(html).toContain("Assigned to yourself · Pending");
    expect(html).toContain(
      "Replied publicly to Maya · Waiting for Maya&#x27;s tour reply",
    );
    expect(html).toContain("Added an internal note · Pending");
    const button = buttonFor(html, "Continue as Maya");
    expect(button).not.toBe("");
    expect(isDisabled(button)).toBe(false);
    expect(html).toMatch(
      /<form[^>]*action="\/api\/demo\/switch"[^>]*method="post"[^>]*>[\s\S]*?<input[^>]*name="persona"[^>]*value="customer"[\s\S]*?<input[^>]*name="intent"[^>]*value="mission"/,
    );
    expect(statusRegion(html)).toContain(
      "Step 2 of 4. Maya needs to reply first",
    );
  });

  it("renders step 2 with pending checklist disabled until all three rows are true", () => {
    const html = renderToStaticMarkup(
      <Step2Guide
        blockedByMaya={false}
        checklist={{
          assignedSelf: true,
          repliedPublicly: false,
          addedInternalNote: true,
        }}
      />,
    );

    expect(html).toMatch(/<h2[^>]*>Answer as support<\/h2>/);
    expect(html).toContain(
      "You are Jordan, the agent. Finish all three steps to continue as Maya.",
    );
    expect(html).toContain("Assigned to yourself · Done");
    expect(html).toContain("Replied publicly to Maya · Pending");
    expect(html).toContain("Added an internal note · Done");
    expect(isDisabled(buttonFor(html, "Continue as Maya"))).toBe(true);
    expect(statusRegion(html)).toContain("Step 2 of 4. Answer as support");
  });

  it("renders step 2 with all three ticks and an enabled Continue as Maya", () => {
    const html = renderToStaticMarkup(
      <Step2Guide
        blockedByMaya={false}
        checklist={{
          assignedSelf: true,
          repliedPublicly: true,
          addedInternalNote: true,
        }}
      />,
    );

    expect(html).toContain("Assigned to yourself · Done");
    expect(html).toContain("Replied publicly to Maya · Done");
    expect(html).toContain("Added an internal note · Done");
    expect(html).toContain("text-success");
    expect(isDisabled(buttonFor(html, "Continue as Maya"))).toBe(false);
  });

  it("renders step 3 RevealCard with note-neutral copy, pinned proof links, skip and mission switch to Priya", () => {
    const html = renderToStaticMarkup(<Step3Reveal />);

    expect(html).toContain("What just happened · Step 3 of 4");
    expect(html).toMatch(
      /<h2[^>]*>Maya can&#x27;t receive internal notes\.<\/h2>/,
    );
    expect(html).toContain(
      "This is Maya&#x27;s view of TCK-1046. Internal notes stay on the support side and never reach a customer&#x27;s page or thread.",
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
      'href="https://github.com/darkside1337/tcktr/blob/eacc10c/features/conversations/tests/queries.integration.test.ts"',
    );
    expect(html).toContain(
      'href="https://github.com/darkside1337/tcktr/blob/eacc10c/docs/adr/0006-derived-record-visibility.md"',
    );
    expect(html).toMatch(
      /<form[^>]*action="\/api\/demo\/switch"[^>]*method="post"[^>]*>[\s\S]*?<input[^>]*name="persona"[^>]*value="owner"[\s\S]*?<input[^>]*name="intent"[^>]*value="mission"[\s\S]*?<button[^>]*type="submit"[^>]*>Continue as Priya<\/button>/,
    );
    expect(buttonFor(html, "Continue as Priya")).toContain(
      "max-[720px]:w-full",
    );
    expect(buttonFor(html, "Skip tour")).toContain('type="button"');
    expect(html).not.toContain("the note you just saw");
    expect(statusRegion(html)).toContain(
      "What just happened · Step 3 of 4. Maya can&#x27;t receive internal notes.",
    );
    const body = html.indexOf("This is Maya&#x27;s view of TCK-1046");
    const links = html.indexOf("See the RLS policy test");
    const action = html.indexOf("Continue as Priya");
    expect(links).toBeGreaterThan(body);
    expect(action).toBeGreaterThan(links);
  });

  it("renders the ready step 4 receipt with three evidence rows and Explore freely as a POST action", () => {
    const html = renderToStaticMarkup(
      <Step4Guide
        assignmentSlug="harbour-supply-xyz"
        anchorId="m2"
        evidence={ALL_PRESENT}
        missingEvidence={[]}
      />,
    );

    expect(html).toContain('data-step="4"');
    expect(html).toContain("Step 4 of 4");
    expect(html).toMatch(/<h2[^>]*>Priya sees the whole record<\/h2>/);
    expect(html).toContain(
      "You are Priya, the owner. TCK-1046 now shows the work:",
    );
    const escape = (value: string) =>
      value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    for (const [source, detail, when] of [
      [
        "Ticket history",
        "Jordan Blake assigned the ticket to Jordan Blake",
        "Just now",
      ],
      [
        "Conversation",
        "Jordan Blake sent a public reply to Maya Chen",
        "Just now",
      ],
      [
        "Internal note",
        "Jordan Blake added an internal note (staff only)",
        "Just now",
      ],
    ]) {
      expect(html).toMatch(
        new RegExp(
          `<li[^>]*>[\\s\\S]*?${escape(source)}[\\s\\S]*?${escape(detail)}[\\s\\S]*?${escape(when)}[\\s\\S]*?</li>`,
        ),
      );
    }
    expect(html).toContain('href="/o/harbour-supply-xyz/tickets/1046"');
    expect(html).toContain("Open ticket history");
    expect(html).toContain("Explore freely");
    expect(html).not.toContain("?tour=free");
    const explore = buttonFor(html, "Explore freely");
    expect(explore).toContain('type="button"');
    expect(explore).toContain("max-[720px]:w-full");
    expect(statusRegion(html)).toContain(
      "You are Priya, the owner. TCK-1046 now shows the work:",
    );
  });

  it("renders missing-evidence step 4 guidance with the earliest missing next step and unreadable rows as pending", () => {
    const html = renderToStaticMarkup(
      <Step4Guide
        assignmentSlug="harbour-supply-xyz"
        anchorId="m2"
        evidence={MISSING_NOTE}
        missingEvidence={["note"]}
      />,
    );

    expect(html).toContain("Step 4 of 4 · Next step");
    expect(html).toMatch(/<h2[^>]*>One record is still missing<\/h2>/);
    expect(html).toContain(
      "You are Priya, the owner. One record is still missing for TCK-1046. Add Jordan&#x27;s internal note to complete the receipt.",
    );
    expect(html).toContain("Not added yet");
    expect(html).toContain("Pending");
    expect(html).toMatch(
      /<form[^>]*action="\/api\/demo\/switch"[^>]*method="post"[^>]*>[\s\S]*?<input[^>]*name="persona"[^>]*value="agent"[\s\S]*?<input[^>]*name="intent"[^>]*value="mission"[\s\S]*?<button[^>]*type="submit"[^>]*>Continue as Jordan<\/button>/,
    );
    expect(html).toContain('href="/o/harbour-supply-xyz/tickets/1046"');
    expect(buttonFor(html, "Explore freely")).toContain('type="button"');
    expect(statusRegion(html)).toContain(
      "You are Priya, the owner. One record is still missing for TCK-1046. Add Jordan&#x27;s internal note to complete the receipt.",
    );

    const historyMissing = renderToStaticMarkup(
      <Step4Guide
        assignmentSlug="harbour-supply-xyz"
        anchorId="m2"
        evidence={{
          history: "missing",
          conversation: "present",
          note: "unreadable",
        }}
        missingEvidence={["history", "note"]}
      />,
    );
    expect(historyMissing).toContain(
      "Assign TCK-1046 to Jordan to complete the receipt.",
    );
    expect(historyMissing).toContain("Not added yet");
    expect(historyMissing).toContain("Pending");
  });

  it("renders step 4 awaiting Maya's reply when there is no anchor", () => {
    const html = renderToStaticMarkup(
      <Step4Guide
        assignmentSlug="harbour-supply-xyz"
        anchorId={null}
        evidence={{
          history: "missing",
          conversation: "missing",
          note: "missing",
        }}
        missingEvidence={["history", "conversation", "note"]}
      />,
    );

    expect(html).toContain("Step 4 of 4 · Next step");
    expect(html).toMatch(/<h2[^>]*>Start with Maya&#x27;s reply<\/h2>/);
    expect(html).toContain(
      "You are Priya, the owner. The receipt needs Maya&#x27;s tour reply first.",
    );
    expect(html).toMatch(
      /<form[^>]*action="\/api\/demo\/switch"[^>]*method="post"[^>]*>[\s\S]*?<input[^>]*name="persona"[^>]*value="customer"[\s\S]*?<input[^>]*name="intent"[^>]*value="mission"[\s\S]*?<button[^>]*type="submit"[^>]*>Continue as Maya<\/button>/,
    );
    expect(statusRegion(html)).toContain(
      "You are Priya, the owner. The receipt needs Maya&#x27;s tour reply first.",
    );
  });
});

describe("RTL ticket-code isolation", () => {
  afterEach(() => {
    mocks.locale = "en-GB";
  });

  it("isolates TCK-1046 in Arabic owner, reveal and recovery copy including status", () => {
    mocks.locale = "ar-u-ca-gregory-nu-latn";
    const ready = renderToStaticMarkup(
      <Step4Guide
        assignmentSlug="harbour-supply-xyz"
        anchorId="m2"
        evidence={ALL_PRESENT}
        missingEvidence={[]}
      />,
    );
    const missing = renderToStaticMarkup(
      <Step4Guide
        assignmentSlug="harbour-supply-xyz"
        anchorId="m2"
        evidence={MISSING_NOTE}
        missingEvidence={["note"]}
      />,
    );
    const reveal = renderToStaticMarkup(<Step3Reveal />);
    const recovery = [
      renderToStaticMarkup(<RecoveryPanel reason="ticket_closed" />),
      renderToStaticMarkup(<RecoveryPanel reason="ticket_missing" />),
      renderToStaticMarkup(<RecoveryPanel reason="composer_unavailable" />),
    ];

    for (const html of [ready, missing, reveal, ...recovery]) {
      expect(html).toContain('<bdi dir="ltr">TCK-1046</bdi>');
      expect(
        html.replaceAll('<bdi dir="ltr">TCK-1046</bdi>', ""),
      ).not.toContain("TCK-1046");
    }
    expect(statusRegion(ready)).toContain('<bdi dir="ltr">TCK-1046</bdi>');
    expect(statusRegion(missing)).toContain('<bdi dir="ltr">TCK-1046</bdi>');
  });

  it("leaves English copy byte-identical without bdi wrappers", () => {
    const html = renderToStaticMarkup(
      <Step4Guide
        assignmentSlug="harbour-supply-xyz"
        anchorId="m2"
        evidence={ALL_PRESENT}
        missingEvidence={[]}
      />,
    );

    expect(html).not.toContain("<bdi");
    expect(html).toContain(
      "You are Priya, the owner. TCK-1046 now shows the work:",
    );
  });
});

describe("RecoveryPanel", () => {
  it.each([
    [
      "membership_lost",
      "You no longer have access to this workspace.",
      "lost its membership",
    ],
    [
      "role_lost",
      "Your role no longer fits this tour.",
      "no longer has the role",
    ],
    [
      "ticket_missing",
      "This ticket is missing.",
      "it is not available in this workspace",
    ],
    ["ticket_closed", "This ticket is closed.", "needs an open TCK-1046"],
    [
      "composer_unavailable",
      "You can&#x27;t reply on this ticket.",
      "with a reply composer",
    ],
  ] as const)(
    "maps %s to its recovery copy and Reset/Exit actions without guide progress",
    (reason, title, bodyFragment) => {
      const html = renderToStaticMarkup(
        <RecoveryPanel reason={reason as OffScriptReason} />,
      );

      expect(html).toContain('aria-labelledby="tk-recovery-title"');
      expect(html).toContain("Tour paused");
      expect(html).toContain('id="tk-recovery-title"');
      expect(html).toMatch(new RegExp(`<h2[^>]*>${title}</h2>`));
      expect(html).toContain(bodyFragment);
      expect(html).toContain("Reset demo");
      expect(html).toContain("Exit demo");
      expect(html).not.toContain("data-step=");
      expect(html).not.toContain("data-bar=");
      expect(buttonFor(html, "Reset demo")).toContain('type="button"');
      expect(buttonFor(html, "Exit demo")).toContain("min-h-11");
    },
  );
});
