import { describe, expect, it } from "vitest";
import { MEMBER_STATUS_KEYS } from "@/features/members/domain";
import {
  memberActionPrompt,
  memberSuccessNotice,
} from "@/features/members/components/member-action-copy";
import { formatUtcShortDate } from "@/lib/i18n/format";
import { isolateAuto } from "@/lib/i18n/bidi";
import { ROLE_LABEL_KEYS } from "@/lib/permissions/roles";
import { createTestTranslator } from "@/tests/support/i18n";

const ARABIC = "ar-u-ca-gregory-nu-latn";

// The members vocabulary and sentences: English stays byte-identical, Arabic
// follows the §7 glossary with Latin digits (D4).
describe("members copy", () => {
  const en = createTestTranslator("en-GB");
  const ar = createTestTranslator(ARABIC);

  it("keeps the English count byte-identical", () => {
    expect(en("Members.count", { count: 0 })).toBe("0 members");
    expect(en("Members.count", { count: 1 })).toBe("1 member");
    expect(en("Members.count", { count: 4 })).toBe("4 members");
  });

  it("uses a distinct Arabic plural branch per category with Latin digits", () => {
    const samples: number[] = [0, 1, 2, 3, 11, 100];
    const forms = samples.map((count) => ar("Members.count", { count }));

    // zero, one, two, few, many, other: the six samples cover all six.
    expect(new Set(forms).size).toBe(6);
    for (const count of [3, 11, 100]) {
      expect(forms[samples.indexOf(count)]).toContain(String(count));
    }
    for (const form of forms) {
      expect(form).not.toMatch(/[٠-٩]/);
    }
  });

  it("resolves the glossary status and role vocabulary", () => {
    expect(ar(MEMBER_STATUS_KEYS.active)).toBe("نشط");
    expect(ar(MEMBER_STATUS_KEYS.suspended)).toBe("موقوف");
    expect(ar(MEMBER_STATUS_KEYS.removed)).toBe("مُزال");
    expect(ar(MEMBER_STATUS_KEYS.deleted_user)).toBe("محذوف");
    expect(ar(ROLE_LABEL_KEYS.owner)).toBe("المالك");
    expect(ar(ROLE_LABEL_KEYS.admin)).toBe("المشرف");
    expect(ar(ROLE_LABEL_KEYS.agent)).toBe("موظف الدعم");
    expect(ar(ROLE_LABEL_KEYS.customer)).toBe("العميل");
  });

  it("keeps the English prompts byte-identical and interpolates the name", () => {
    const target = {
      membershipId: "m-1",
      displayName: "Tom Okafor",
      role: "agent" as const,
      status: "active" as const,
    };

    expect(
      memberActionPrompt(en, target, { type: "status", action: "suspend" }),
    ).toEqual({
      title: "Suspend Tom Okafor?",
      description:
        "Tom Okafor loses access immediately. Assigned open tickets become unassigned. History and past replies stay.",
      confirmLabel: "Suspend member",
      destructive: true,
    });

    const arabic = memberActionPrompt(ar, target, {
      type: "status",
      action: "suspend",
    });
    expect(arabic.title).toContain("Tom Okafor");
    expect(arabic.title).toContain("إيقاف");
    expect(arabic.confirmLabel).toBe("إيقاف العضو");
  });

  it("keeps the English success notices byte-identical and renders the Arabic role", () => {
    expect(
      memberSuccessNotice(en, "role_changed", {
        displayName: "Tom Okafor",
        role: "admin",
      }),
    ).toEqual({
      title: "Role changed",
      body: "Tom Okafor is now an admin. The change is in the audit log.",
    });

    const arabic = memberSuccessNotice(ar, "role_changed", {
      displayName: "Tom Okafor",
      role: "admin",
    });
    expect(arabic.title).toBe("تم تغيير الدور");
    expect(arabic.body).toContain("Tom Okafor");
    expect(arabic.body).toContain("مشرف");
  });

  it("isolates mixed-script member names in Arabic sentences only", () => {
    const mixed = "Tom أوكاfor";
    const isolated = isolateAuto(mixed);
    const target = {
      membershipId: "m-1",
      displayName: mixed,
      role: "agent" as const,
      status: "active" as const,
    };

    // English parity: the default path leaves the name unwrapped.
    const english = memberActionPrompt(en, target, {
      type: "status",
      action: "suspend",
    });
    expect(english.title).toBe(`Suspend ${mixed}?`);
    expect(english.title).not.toContain("\u2068");

    const arabic = memberActionPrompt(
      ar,
      target,
      { type: "status", action: "suspend" },
      isolateAuto,
    );
    expect(arabic.title).toContain(isolated);
    expect(arabic.description).toContain(isolated);

    const remove = memberActionPrompt(
      ar,
      target,
      { type: "status", action: "remove" },
      isolateAuto,
    );
    expect(remove.confirmLabel).toContain(isolated);

    const notice = memberSuccessNotice(
      ar,
      "role_changed",
      { displayName: mixed, role: "admin" },
      isolateAuto,
    );
    expect(notice.body).toContain(isolated);
    expect(notice.body).toContain("مشرف");
  });

  it("formats the row dates in UTC with Latin digits in both locales", () => {
    const value = "2026-12-01T23:30:00.000Z";
    expect(formatUtcShortDate(value, "en-GB")).toBe("1 Dec 2026");
    const arabic = formatUtcShortDate(value, ARABIC);
    expect(arabic).toContain("2026");
    expect(arabic).not.toMatch(/[٠-٩]/);
  });
});
