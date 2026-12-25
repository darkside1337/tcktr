import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  demoBarPersonaFor,
  demoPersonaForUser,
  demoRemainingSeconds,
  formatDemoRemaining,
} from "@/features/demo/components/demo-bar-state";
import { DemoBarHost } from "@/features/demo/components/demo-bar-host";
import type { DemoAssignmentSummary } from "@/features/demo/domain";

const ASSIGNMENT: DemoAssignmentSummary = {
  assignmentId: "assignment-1",
  organizationId: "org-1",
  organizationSlug: "harbour-supply",
  personaUserIds: {
    customer: "maya-id",
    agent: "jordan-id",
    owner: "priya-id",
  },
  idleExpiresAt: "2026-12-25T22:00:00.000Z",
  expiresAt: "2026-12-25T23:00:00.000Z",
};

describe("demo bar state helpers", () => {
  it("uses the earlier of idle and absolute expiry and floors remaining seconds", () => {
    const now = Date.parse("2026-12-25T21:00:00.000Z");
    expect(demoRemainingSeconds(ASSIGNMENT, now)).toBe(3600);

    const shortIdle = {
      ...ASSIGNMENT,
      idleExpiresAt: "2026-12-25T21:57:42.900Z",
    };
    expect(demoRemainingSeconds(shortIdle, now)).toBe(3462);

    const shortAbsolute = {
      ...ASSIGNMENT,
      idleExpiresAt: "2026-12-25T23:30:00.000Z",
      expiresAt: "2026-12-25T21:05:00.000Z",
    };
    expect(demoRemainingSeconds(shortAbsolute, now)).toBe(300);

    expect(
      demoRemainingSeconds(ASSIGNMENT, Date.parse("2026-12-25T23:30:00.000Z")),
    ).toBe(0);
  });

  it("keeps the visible countdown and ISO 8601 duration in sync", () => {
    expect(formatDemoRemaining(3462)).toEqual({
      time: "57:42",
      timeIso: "PT57M42S",
    });
    expect(formatDemoRemaining(0)).toEqual({ time: "0:00", timeIso: "PT0M0S" });
    expect(formatDemoRemaining(3600)).toEqual({
      time: "60:00",
      timeIso: "PT60M0S",
    });
  });

  it("derives the persona from claims.sub against the assignment map", () => {
    expect(demoPersonaForUser(ASSIGNMENT.personaUserIds, "maya-id")).toBe(
      "customer",
    );
    expect(demoPersonaForUser(ASSIGNMENT.personaUserIds, "jordan-id")).toBe(
      "agent",
    );
    expect(demoPersonaForUser(ASSIGNMENT.personaUserIds, "priya-id")).toBe(
      "owner",
    );
    expect(demoPersonaForUser(ASSIGNMENT.personaUserIds, "someone-else")).toBe(
      "customer",
    );
    expect(demoBarPersonaFor("customer")).toBe("maya");
    expect(demoBarPersonaFor("agent")).toBe("jordan");
    expect(demoBarPersonaFor("owner")).toBe("priya");
  });
});

describe("DemoBarHost", () => {
  it("renders synced time, current persona aria-pressed state and real POST forms", () => {
    const html = renderToStaticMarkup(
      <DemoBarHost
        assignment={ASSIGNMENT}
        currentUserId="jordan-id"
        initialRemainingSeconds={3462}
      />,
    );

    expect(html).toContain('role="region"');
    expect(html).toContain('aria-label="Live sandbox"');
    expect(html).toContain('data-persona="jordan"');
    expect(html).toMatch(/<time[^>]*dateTime="PT57M42S"[^>]*>57:42<\/time>/);
    expect(html).toContain("Jordan Blake");
    expect(html).toContain("Agent");

    const buttons = [...html.matchAll(/<button\b[^>]*>/g)].map(
      (match) => match[0],
    );
    const pressed = (label: string) =>
      buttons.find((button) => button.includes(`aria-label="${label}"`));
    expect(pressed("Switch to Maya Chen, Customer")).toContain(
      'aria-pressed="false"',
    );
    expect(pressed("Switch to Jordan Blake, Agent")).toContain(
      'aria-pressed="true"',
    );
    expect(pressed("Switch to Priya Nair, Owner")).toContain(
      'aria-pressed="false"',
    );

    for (const persona of ["customer", "agent", "owner"]) {
      expect(html).toMatch(
        new RegExp(
          `<form[^>]*action="/api/demo/switch"[^>]*method="post"[^>]*>[\\s\\S]*?<input[^>]*name="persona"[^>]*value="${persona}"`,
        ),
      );
    }
    expect(html).toMatch(
      /<form[^>]*action="\/api\/demo\/reset"[^>]*method="post"/,
    );
    expect(html).toMatch(
      /<form[^>]*action="\/api\/demo\/exit"[^>]*method="post"/,
    );
    expect(html).toContain("Reset demo");
    expect(html).toContain("Exit demo");
  });

  it("marks the customer persona active on a fresh Maya session", () => {
    const html = renderToStaticMarkup(
      <DemoBarHost
        assignment={ASSIGNMENT}
        currentUserId="maya-id"
        initialRemainingSeconds={60}
      />,
    );

    expect(html).toContain('data-persona="maya"');
    expect(html).toContain("Maya Chen");
    expect(html).toContain("Customer");
    expect(html).toMatch(
      /<button[^>]*aria-label="Switch to Maya Chen, Customer"[^>]*aria-pressed="true"/,
    );
    expect(html).toContain('dateTime="PT1M0S"');
  });
});
