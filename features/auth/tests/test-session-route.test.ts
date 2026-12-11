import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "../../../app/api/test/session/route";

const originalE2E = process.env.E2E_TEST_AUTH;

function post(body: unknown) {
  return POST(
    new Request("http://localhost/api/test/session", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

beforeEach(() => {
  process.env.E2E_TEST_AUTH = "1";
});

afterEach(() => {
  vi.unstubAllEnvs();
  if (originalE2E === undefined) {
    delete process.env.E2E_TEST_AUTH;
  } else {
    process.env.E2E_TEST_AUTH = originalE2E;
  }
});

describe("POST /api/test/session", () => {
  it("is not found when the test-auth flag is unset", async () => {
    delete process.env.E2E_TEST_AUTH;

    const response = await post({
      email: "e2e+run@example.test",
      password: "correct-horse",
    });

    expect(response.status).toBe(404);
  });

  it("is not found in production even with the flag set", async () => {
    vi.stubEnv("NODE_ENV", "production");

    const response = await post({
      email: "e2e+run@example.test",
      password: "correct-horse",
    });

    expect(response.status).toBe(404);
  });

  it("rejects an address that is not an e2e address", async () => {
    const response = await post({
      email: "person@example.test",
      password: "correct-horse",
    });

    expect(response.status).toBe(400);
  });

  it("rejects an empty password", async () => {
    const response = await post({
      email: "e2e+run@example.test",
      password: "",
    });

    expect(response.status).toBe(400);
  });
});
