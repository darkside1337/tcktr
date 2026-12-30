import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const tourActionMocks = vi.hoisted(() => ({
  setDemoTourModeAction: vi.fn(),
}));

const navigationMocks = vi.hoisted(() => ({
  pathname: "/demo/o/harbour-supply/tickets/1046",
}));

vi.mock("@/features/demo/server/tour-actions", () => ({
  setDemoTourModeAction: tourActionMocks.setDemoTourModeAction,
}));

vi.mock("next/navigation", () => ({
  usePathname: () => navigationMocks.pathname,
}));

import {
  demoBarPersonaFor,
  demoPersonaForUser,
  demoRemainingSeconds,
  demoResumeRouteMatches,
  formatDemoRemaining,
} from "@/features/demo/components/demo-bar-state";
import {
  DemoBarHost,
  resumeDemoTour,
  type DemoTourResume,
} from "@/features/demo/components/demo-bar-host";
import { DemoSessionProvider } from "@/features/demo/components/demo-session";
import type { DemoAssignmentSummary } from "@/features/demo/domain";
import { createTestTranslator } from "@/tests/support/i18n";

const en = createTestTranslator("en-GB");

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

function renderHost({
  currentUserId = "jordan-id",
  initialRemainingSeconds = 3462,
  canResume,
  tourResume,
  pathname,
}: {
  currentUserId?: string;
  initialRemainingSeconds?: number;
  canResume?: boolean;
  tourResume?: DemoTourResume;
  pathname?: string;
} = {}) {
  if (pathname !== undefined) {
    navigationMocks.pathname = pathname;
  }
  return renderToStaticMarkup(
    <DemoSessionProvider initialRemainingSeconds={initialRemainingSeconds}>
      <DemoBarHost
        assignment={ASSIGNMENT}
        currentUserId={currentUserId}
        canResume={canResume}
        tourResume={tourResume}
      />
    </DemoSessionProvider>,
  );
}

function buttonFor(html: string, text: string) {
  const escaped = text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return html.match(new RegExp(`<button[^>]*>${escaped}</button>`))?.[0] ?? "";
}

beforeEach(() => {
  vi.clearAllMocks();
  navigationMocks.pathname = "/demo/o/harbour-supply/tickets/1046";
});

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

  it("matches Resume only on each persona's guide route", () => {
    expect(
      demoResumeRouteMatches(
        "owner",
        "harbour-supply",
        "/demo/o/harbour-supply",
      ),
    ).toBe(true);
    expect(
      demoResumeRouteMatches(
        "owner",
        "harbour-supply",
        "/demo/o/harbour-supply/",
      ),
    ).toBe(true);
    expect(
      demoResumeRouteMatches(
        "owner",
        "harbour-supply",
        "/demo/o/harbour-supply/tickets/1046",
      ),
    ).toBe(false);

    for (const persona of ["customer", "agent"] as const) {
      expect(
        demoResumeRouteMatches(
          persona,
          "harbour-supply",
          "/demo/o/harbour-supply/tickets/1046",
        ),
      ).toBe(true);
      expect(
        demoResumeRouteMatches(
          persona,
          "harbour-supply",
          "/demo/o/harbour-supply/tickets/1046/",
        ),
      ).toBe(true);
      expect(
        demoResumeRouteMatches(
          persona,
          "harbour-supply",
          "/demo/o/harbour-supply",
        ),
      ).toBe(false);
      expect(
        demoResumeRouteMatches(
          persona,
          "harbour-supply",
          "/demo/o/harbour-supply/tickets",
        ),
      ).toBe(false);
    }

    expect(
      demoResumeRouteMatches(
        "customer",
        "harbour-supply",
        "/demo/o/other-org/tickets/1046",
      ),
    ).toBe(false);
    expect(demoResumeRouteMatches("customer", "harbour-supply", null)).toBe(
      false,
    );
  });
});

describe("DemoBarHost", () => {
  it("renders synced time from the session, current persona aria-pressed state and real POST forms", () => {
    const html = renderHost();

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
    expect(pressed("Switch to Paul Novak, Owner")).toContain(
      'aria-pressed="false"',
    );

    for (const persona of ["customer", "agent", "owner"]) {
      expect(html).toMatch(
        new RegExp(
          `<form[^>]*action="/demo/api/switch"[^>]*method="post"[^>]*>[\\s\\S]*?<input[^>]*name="persona"[^>]*value="${persona}"`,
        ),
      );
    }
    expect(html).toMatch(
      /<form[^>]*action="\/demo\/api\/reset"[^>]*method="post"/,
    );
    expect(html).toMatch(
      /<form[^>]*action="\/demo\/api\/exit"[^>]*method="post"/,
    );
    expect(html).toContain("Reset demo");
    expect(html).toContain("Exit demo");
    expect(html).not.toContain("Resume tour");
  });

  it("marks the customer persona active on a fresh Maya session", () => {
    const html = renderHost({
      currentUserId: "maya-id",
      initialRemainingSeconds: 60,
    });

    expect(html).toContain('data-persona="maya"');
    expect(html).toContain("Maya Chen");
    expect(html).toContain("Customer");
    expect(html).toMatch(
      /<button[^>]*aria-label="Switch to Maya Chen, Customer"[^>]*aria-pressed="true"/,
    );
    expect(html).toContain('dateTime="PT1M0S"');
  });

  it("shows the quiet Resume tour action before Reset only when resumable", () => {
    const html = renderHost({ canResume: true });

    expect(buttonFor(html, en("Demo.tour.resume"))).toContain("Resume tour");
    const resume = html.indexOf(">Resume tour</button>");
    const reset = html.indexOf(">Reset demo</button>");
    const exit = html.indexOf(">Exit demo</button>");
    expect(resume).toBeGreaterThan(-1);
    expect(resume).toBeLessThan(reset);
    expect(reset).toBeLessThan(exit);
    expect(buttonFor(html, "Resume tour")).not.toMatch(/\sdisabled=""/);
  });

  it("shows Resume after client navigation to the guide route while FREE and hides it on leaving", () => {
    const tourResume: DemoTourResume = {
      cookieFree: true,
      resumeStep: "step1",
    };

    const nonGuide = renderHost({
      currentUserId: "maya-id",
      pathname: "/demo/o/harbour-supply/tickets",
      tourResume,
    });
    expect(nonGuide).not.toContain("Resume tour");

    const guide = renderHost({
      currentUserId: "maya-id",
      pathname: "/demo/o/harbour-supply/tickets/1046",
      tourResume,
    });
    expect(buttonFor(guide, en("Demo.tour.resume"))).toContain("Resume tour");

    const left = renderHost({
      currentUserId: "maya-id",
      pathname: "/demo/o/harbour-supply",
      tourResume,
    });
    expect(left).not.toContain("Resume tour");
  });

  it("keeps Resume hidden when the resume step is null or the cookie is not FREE", () => {
    const closed = renderHost({
      currentUserId: "maya-id",
      pathname: "/demo/o/harbour-supply/tickets/1046",
      tourResume: { cookieFree: true, resumeStep: null },
    });
    expect(closed).not.toContain("Resume tour");

    const active = renderHost({
      currentUserId: "maya-id",
      pathname: "/demo/o/harbour-supply/tickets/1046",
      tourResume: { cookieFree: false, resumeStep: "step1" },
    });
    expect(active).not.toContain("Resume tour");
  });

  it("shows Resume for the owner only on the dashboard guide route", () => {
    const tourResume: DemoTourResume = {
      cookieFree: true,
      resumeStep: "step4",
    };

    const ticketRoute = renderHost({
      currentUserId: "priya-id",
      pathname: "/demo/o/harbour-supply/tickets/1046",
      tourResume,
    });
    expect(ticketRoute).not.toContain("Resume tour");

    const dashboard = renderHost({
      currentUserId: "priya-id",
      pathname: "/demo/o/harbour-supply",
      tourResume,
    });
    expect(buttonFor(dashboard, en("Demo.tour.resume"))).toContain(
      "Resume tour",
    );
  });

  it("disables every action and announces expiry when the session is expired", () => {
    const html = renderHost({
      initialRemainingSeconds: 0,
      canResume: true,
    });

    expect(html).toContain('data-expired="true"');
    expect(html).toMatch(/<time[^>]*dateTime="PT0M0S"[^>]*>0:00<\/time>/);
    for (const label of [
      "Maya",
      "Jordan",
      "Paul",
      "Resume tour",
      "Reset demo",
      "Exit demo",
    ]) {
      expect(buttonFor(html, label), label).toContain("disabled");
    }
    expect(html).toContain(en("Demo.tour.expiryAnnouncement"));
    expect(html.match(/role="status"/g)).toHaveLength(1);
  });
});

describe("resumeDemoTour", () => {
  it("clears the tour cookie and reloads the current page on success", async () => {
    tourActionMocks.setDemoTourModeAction.mockResolvedValue({ ok: true });
    const reload = vi.fn();

    await expect(resumeDemoTour(reload)).resolves.toBe(true);

    expect(tourActionMocks.setDemoTourModeAction).toHaveBeenCalledWith(
      "resume",
    );
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("leaves the page in place when the server action fails", async () => {
    tourActionMocks.setDemoTourModeAction.mockResolvedValue({ ok: false });
    const reload = vi.fn();

    await expect(resumeDemoTour(reload)).resolves.toBe(false);

    expect(tourActionMocks.setDemoTourModeAction).toHaveBeenCalledWith(
      "resume",
    );
    expect(reload).not.toHaveBeenCalled();
  });
});
