import { createHash, randomBytes } from "node:crypto";
import { expect } from "@playwright/test";

// A real local PKCE code: the app's callback is exercised through the same
// /auth/callback the Google provider reaches, via the local email provider's
// one-time link. The challenge and verifier are ours, so the callback's server
// client can complete the exchange. Shared by the invite-return and the
// locale-survival specs.

type OtpExchange = { code: string; verifier: string };

type MailpitMessage = {
  ID: string;
  To: { Address: string }[];
};

async function readJson<T>(
  url: URL,
): Promise<{ ok: boolean; status: number; data?: T; error?: string }> {
  try {
    const response = await fetch(url);
    const status = response.status;
    if (!response.ok) {
      return { ok: false, status, error: `HTTP ${status}` };
    }

    try {
      const data = (await response.json()) as T;
      return { ok: true, status, data };
    } catch (error) {
      return {
        ok: false,
        status,
        error:
          error instanceof Error
            ? `invalid JSON: ${error.message}`
            : "invalid JSON response",
      };
    }
  } catch (error) {
    return {
      ok: false,
      status: 0,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

async function waitForVerifyUrl(
  mailpitUrl: URL,
  email: string,
): Promise<string> {
  let lastMessagesStatus = "not requested";
  let lastMessageStatus = "not requested";
  let lastMessageDetailIssue = "none";
  let verifyUrl = "";

  try {
    await expect
      .poll(
        async () => {
          const listResult = await readJson<{ messages?: MailpitMessage[] }>(
            new URL("/api/v1/messages", mailpitUrl),
          );
          lastMessagesStatus = String(listResult.status);
          if (!listResult.ok || !listResult.data) {
            lastMessageDetailIssue =
              listResult.error ?? "messages request failed";
            return "";
          }

          const message = listResult.data.messages?.find((candidate) =>
            candidate.To.some(
              (recipient) =>
                recipient.Address.toLowerCase() === email.toLowerCase(),
            ),
          );

          if (!message) {
            lastMessageStatus = "not requested";
            lastMessageDetailIssue = "no matching message";
            return "";
          }

          const detailResult = await readJson<{ Text?: string }>(
            new URL(`/api/v1/message/${message.ID}`, mailpitUrl),
          );
          lastMessageStatus = String(detailResult.status);
          if (!detailResult.ok || !detailResult.data) {
            lastMessageDetailIssue =
              detailResult.error ?? "message detail request failed";
            return "";
          }

          const match = detailResult.data.Text?.match(
            /https?:\/\/\S+\/verify\?[^\s]+/,
          )?.[0];
          if (!match) {
            lastMessageDetailIssue = "verify URL missing in message text";
            return "";
          }

          lastMessageDetailIssue = "none";
          verifyUrl = match;
          return match;
        },
        { intervals: [100, 250, 500, 1000], timeout: 15_000 },
      )
      .not.toBe("");
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      `the local sign-in email did not arrive for ${email} (messages status: ${lastMessagesStatus}, message status: ${lastMessageStatus}, detail: ${lastMessageDetailIssue}): ${reason}`,
    );
  }

  return verifyUrl;
}

export async function pkceCodeForEmail(
  email: string,
  baseURL: string,
): Promise<OtpExchange> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !publishableKey) {
    throw new Error("The local Supabase URL and publishable key are required");
  }

  const verifier = randomBytes(48).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");

  const otp = await fetch(`${supabaseUrl}/auth/v1/otp`, {
    method: "POST",
    headers: { apikey: publishableKey, "Content-Type": "application/json" },
    body: JSON.stringify({
      email,
      create_user: false,
      code_challenge: challenge,
      code_challenge_method: "s256",
      redirect_to: `${baseURL}/auth/callback`,
    }),
  });
  if (!otp.ok) {
    throw new Error(`could not request a local sign-in link: ${otp.status}`);
  }

  const mailpitUrl = new URL(supabaseUrl);
  mailpitUrl.port = "54324";

  const verifyUrl = await waitForVerifyUrl(mailpitUrl, email);

  const verified = await fetch(verifyUrl, { redirect: "manual" });
  const location = verified.headers.get("location");
  const code = location ? new URL(location).searchParams.get("code") : null;

  if (!code) {
    throw new Error("the local sign-in link did not return a PKCE code");
  }

  return { code, verifier };
}
