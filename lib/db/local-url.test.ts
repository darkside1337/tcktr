import { describe, expect, it } from "vitest";
import { assertLocalValue } from "./local-url";

describe("assertLocalValue", () => {
  it.each([
    "http://localhost:54321",
    "http://LOCALHOST:54321",
    "http://127.0.0.1:54321",
    "http://[::1]:54321",
    "postgresql://user:pw@[::1]:54322/postgres",
    "postgresql://user:pw@localhost:54322/postgres?host=127.0.0.1",
  ])("accepts loopback URL %s", (url) => {
    expect(() => assertLocalValue("URL", url)).not.toThrow();
  });

  it.each([
    "http://db.example.com:54321",
    "http://localhost:54321/?host=db.example.com",
    "http://localhost:54321/?hostaddr=db.example.com",
    "postgresql://user:pw@127.0.0.1:54322/postgres?host=db.example.com",
    "postgresql://user:pw@127.0.0.1:54322/postgres?hostaddr=db.example.com",
    "postgresql://user:pw@127.0.0.1:54322/postgres?host=127.0.0.1&host=db.example.com",
  ])("rejects URL %s", (url) => {
    expect(() => assertLocalValue("URL", url)).toThrow(/Only the local/);
  });

  it("rejects a value that is not a URL", () => {
    expect(() => assertLocalValue("URL", "not a url")).toThrow(
      /not a valid URL/,
    );
  });
});
