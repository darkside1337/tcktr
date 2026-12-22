import { describe, expect, it } from "vitest";
import { INVITATION_STATUS_KEYS } from "@/features/invitations/domain/invitation";
import {
  invitationRecipientName,
  revokeInvitationPrompt,
} from "@/features/invitations/components/revoke-invitation-dialog";
import { createTestTranslator } from "@/tests/support/i18n";
import { isolateAuto } from "@/lib/i18n/bidi";

const ARABIC = "ar-u-ca-gregory-nu-latn";

// The invitations vocabulary and revoke sentence: English stays byte-identical,
// Arabic follows the §7 glossary with Latin digits (D4).
describe("invitations copy", () => {
  const en = createTestTranslator("en-GB");
  const ar = createTestTranslator(ARABIC);

  it("keeps the English count byte-identical", () => {
    expect(en("Invitations.count", { count: 0 })).toBe("0 invitations");
    expect(en("Invitations.count", { count: 1 })).toBe("1 invitation");
    expect(en("Invitations.count", { count: 3 })).toBe("3 invitations");
  });

  it("uses a distinct Arabic plural branch per category with Latin digits", () => {
    const samples: number[] = [0, 1, 2, 3, 11, 100];
    const forms = samples.map((count) => ar("Invitations.count", { count }));

    expect(new Set(forms).size).toBe(6);
    for (const count of [3, 11, 100]) {
      expect(forms[samples.indexOf(count)]).toContain(String(count));
    }
    for (const form of forms) {
      expect(form).not.toMatch(/[٠-٩]/);
    }
  });

  it("resolves the glossary invitation statuses", () => {
    expect(ar(INVITATION_STATUS_KEYS.pending)).toBe("قيد الانتظار");
    expect(ar(INVITATION_STATUS_KEYS.expired)).toBe("منتهية الصلاحية");
    expect(ar(INVITATION_STATUS_KEYS.accepted)).toBe("مقبولة");
    expect(ar(INVITATION_STATUS_KEYS.revoked)).toBe("ملغاة");
  });

  it("keeps the English revoke prompt byte-identical", () => {
    expect(invitationRecipientName("noah.klein@northwind.co")).toEqual({
      fullName: "Noah Klein",
      firstName: "Noah",
    });
    expect(revokeInvitationPrompt(en, "noah.klein@northwind.co")).toEqual({
      title: "Revoke Noah Klein's invitation?",
      description:
        "The link stops working immediately. The invitation stays in this list as revoked. Noah needs a new invitation to join.",
      confirmLabel: "Revoke invitation",
    });
  });

  it("renders the Arabic revoke prompt with the derived name isolated", () => {
    const arabic = revokeInvitationPrompt(
      ar,
      "noah.klein@northwind.co",
      isolateAuto,
    );
    expect(arabic.title).toContain(isolateAuto("Noah Klein"));
    expect(arabic.title).toContain("إلغاء");
    expect(arabic.description).toContain(isolateAuto("Noah"));
    expect(arabic.confirmLabel).toBe("إلغاء الدعوة");

    // English parity: the default path never adds isolate characters.
    expect(revokeInvitationPrompt(en, "noah.klein@northwind.co").title).toBe(
      "Revoke Noah Klein's invitation?",
    );
  });
});
