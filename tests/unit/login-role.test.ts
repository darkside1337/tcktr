import { describe, expect, it } from "vitest";

import { ensureLoginRole } from "@/scripts/db/login-role.mts";

function fakeClient(rowCount: number) {
  const calls: { text: string; values?: unknown[] }[] = [];
  return {
    calls,
    query: async (text: string, values?: unknown[]) => {
      calls.push({ text, values });
      return { rowCount };
    },
  };
}

describe("ensureLoginRole", () => {
  it("creates a NOLOGIN placeholder before migrations when the role is absent", async () => {
    const client = fakeClient(0);

    await expect(ensureLoginRole(client)).resolves.toBe("created");

    expect(client.calls).toHaveLength(2);
    expect(client.calls[0].text).toContain("from pg_roles");
    expect(client.calls[1].text).toBe(
      "create role tcktr_login nologin noinherit",
    );
  });

  it("leaves an existing role untouched so a non-superuser reset stays safe", async () => {
    const client = fakeClient(1);

    await expect(ensureLoginRole(client)).resolves.toBe("existing");

    expect(client.calls).toHaveLength(1);
    expect(client.calls[0].text).toContain("from pg_roles");
    expect(client.calls.some((call) => /alter role/i.test(call.text))).toBe(
      false,
    );
  });
});
