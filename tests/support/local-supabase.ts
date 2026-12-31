import { createHmac } from "node:crypto";
import { spawnSync } from "node:child_process";

// Reads the local Supabase CLI's JWT secret without logging it so integration
// tests can mint expired JWTs against the local stack only.
let cachedSecret: string | null = null;

export function localJwtSecret(): string {
  if (cachedSecret) return cachedSecret;
  const result = spawnSync("supabase", ["status", "-o", "env"], {
    encoding: "utf8",
  });
  if (result.status !== 0) {
    throw new Error("Could not read local Supabase status for JWT_SECRET");
  }
  const line = result.stdout
    .split("\n")
    .find((entry) => entry.startsWith("JWT_SECRET="));
  if (!line) {
    throw new Error("Local Supabase status did not expose JWT_SECRET");
  }
  const value = line.slice("JWT_SECRET=".length).trim();
  if (!value) throw new Error("Local JWT_SECRET is empty");
  cachedSecret = value;
  return value;
}

function base64url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString("base64")
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

export function signLocalJwt(
  payload: Record<string, unknown>,
  secret: string = localJwtSecret(),
): string {
  const header = base64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = base64url(JSON.stringify(payload));
  const signature = base64url(
    createHmac("sha256", secret).update(`${header}.${body}`).digest(),
  );
  return `${header}.${body}.${signature}`;
}

export function expiredLocalJwt(
  sub: string,
  email = "expired@example.test",
): string {
  const now = Math.floor(Date.now() / 1000);
  return signLocalJwt({
    sub,
    aud: "authenticated",
    role: "authenticated",
    email,
    iat: now - 7200,
    exp: now - 3600,
  });
}
