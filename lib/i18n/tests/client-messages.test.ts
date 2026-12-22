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
      Account: { secret: "not for the client" },
    };

    expect(Object.keys(pickClientMessages(messages))).toEqual([
      ...CLIENT_MESSAGE_NAMESPACES,
    ]);
    expect(pickClientMessages(messages)).not.toHaveProperty("Account");
  });

  it("tolerates a namespace that is not in the active catalog yet", () => {
    expect(pickClientMessages({ Common: { appName: "Tcktr" } })).toEqual({
      Common: { appName: "Tcktr" },
    });
  });
});
