import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  DEMO_LIMITS,
  DEMO_MISSION_TICKET,
  DEMO_ORGANISATION,
  DEMO_PEOPLE,
  DEMO_PERSONAS,
  demoLandingPath,
  demoMissionTicketPath,
} from "@/features/demo/domain";

describe("demo domain", () => {
  it("keeps the browser-safe module free of server-only and Node imports", () => {
    const source = readFileSync("features/demo/domain.ts", "utf8");
    expect(source).not.toContain("server-only");
    expect(source).not.toContain("process.env");
    expect(source).not.toMatch(/from\s+["']node:/);
    expect(source).not.toMatch(/from\s+["']@\/lib\/db/);
  });

  it("lists the personas in tour order", () => {
    expect(DEMO_PERSONAS).toEqual(["customer", "agent", "owner"]);
  });

  it("maps each persona to the Harbour Supply cast", () => {
    expect(DEMO_PEOPLE).toEqual({
      customer: { name: "Maya Chen", initials: "MC", label: "Customer" },
      agent: { name: "Jordan Blake", initials: "JB", label: "Agent" },
      owner: { name: "Paul Novak", initials: "PN", label: "Owner" },
    });
  });

  it("pins the organisation and mission ticket", () => {
    expect(DEMO_ORGANISATION).toEqual({
      name: "Harbour Supply",
      slug: "harbour-supply",
    });
    expect(DEMO_MISSION_TICKET).toEqual({
      number: 1046,
      subject: "Refund missing from February invoice",
    });
  });

  it("pins the bounded lifecycle limits", () => {
    expect(DEMO_LIMITS).toEqual({
      idleTtlSeconds: 900,
      absoluteTtlSeconds: 3600,
      globalActiveCap: 8,
      perIpIssuanceLimit: 10,
      perIpIssuanceWindowSeconds: 3600,
    });
  });

  it("maps personas to their landing route", () => {
    expect(demoLandingPath("customer", "harbour-supply")).toBe(
      "/demo/o/harbour-supply/tickets",
    );
    expect(demoLandingPath("agent", "harbour-supply")).toBe(
      "/demo/o/harbour-supply",
    );
    expect(demoLandingPath("owner", "harbour-supply")).toBe(
      "/demo/o/harbour-supply",
    );
  });

  it("maps organisations to the mission ticket route", () => {
    expect(demoMissionTicketPath("harbour-supply")).toBe(
      "/demo/o/harbour-supply/tickets/1046",
    );
  });
});
