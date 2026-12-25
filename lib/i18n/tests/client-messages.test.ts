import { describe, expect, it } from "vitest";

import {
  CLIENT_MESSAGE_NAMESPACES,
  pickClientMessages,
} from "@/lib/i18n/client-messages";

describe("pickClientMessages", () => {
  it("keeps only allowlisted namespaces", () => {
    const messages = {
      Common: { appName: "Tcktr" },
      Auth: { login: { title: "Sign in" } },
      InviteAcceptance: { goToOrganisations: "Go" },
      Notifications: { bell: { unread: "Notifications" } },
      Organizations: { picker: { title: "Choose an organisation" } },
      Attachments: { field: { remove: "Remove" } },
      Tickets: { list: { title: "Your requests" } },
      Conversations: { composer: { send: "Send reply" } },
      Account: { profile: { title: "Profile" } },
      Dashboard: { freshness: { refresh: "Refresh counts" } },
      Members: { panel: { title: "Members" } },
      Invitations: { panel: { title: "Invitations" } },
      Audit: { title: "Audit log" },
      Demo: { uploads: { off: "Attachments are off in the demo." } },
      FutureFeature: { title: "Not shipped yet" },
    };

    expect(Object.keys(pickClientMessages(messages))).toEqual([
      ...CLIENT_MESSAGE_NAMESPACES,
    ]);
    expect(pickClientMessages(messages)).toHaveProperty("Account");
    expect(pickClientMessages(messages)).toHaveProperty("Dashboard");
    expect(pickClientMessages(messages)).toHaveProperty("Members");
    expect(pickClientMessages(messages)).toHaveProperty("Invitations");
    expect(pickClientMessages(messages)).toHaveProperty("Audit");
    expect(pickClientMessages(messages)).toHaveProperty("Demo");
    expect(pickClientMessages(messages)).not.toHaveProperty("FutureFeature");
  });

  it("tolerates a namespace that is not in the active catalog yet", () => {
    expect(pickClientMessages({ Common: { appName: "Tcktr" } })).toEqual({
      Common: { appName: "Tcktr" },
    });
  });
});
