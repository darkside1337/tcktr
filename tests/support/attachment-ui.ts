import { expect, type Locator, type Page } from "@playwright/test";
import { waitForHydration } from "./hydration";

// Latin tokens that are not English copy on an attachment surface: byte units
// and MIME type names. Shared so a reviewed allowance cannot drift between
// specs; a spec that needs more spreads the list and adds its own entries.
export const ATTACHMENT_BYTE_UNIT_ALLOW = /[\d.]+\s?(B|KB|MB)/g;
export const ATTACHMENT_MIME_TYPE_ALLOW =
  /\b(PNG|JPEG|WebP|GIF|PDF|TXT|CSV|MD)\b/g;
export const ATTACHMENT_LATIN_ALLOW = [
  ATTACHMENT_BYTE_UNIT_ALLOW,
  ATTACHMENT_MIME_TYPE_ALLOW,
];

export type UploadPayload = {
  name: string;
  mimeType: string;
  buffer: Buffer;
};

export function attachmentRow(scope: Page | Locator, name: string): Locator {
  return scope
    .locator("[data-attachment-file]")
    .filter({ hasText: name })
    .first();
}

export function downloadLink(scope: Page | Locator, name: string): Locator {
  return scope.getByRole("link", {
    name: new RegExp(
      `^Download ${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} `,
    ),
  });
}

export async function selectFiles(input: Locator, files: UploadPayload[]) {
  await waitForHydration(input);
  await input.setInputFiles(files);
}

// Subscribes to the download event before clicking, so a fast download can
// never race past the listener.
export async function expectDownload(
  page: Page,
  link: Locator,
  filename: string,
) {
  const downloadPromise = page.waitForEvent("download");
  await link.click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe(filename);
  expect(await download.failure()).toBeNull();
}

export function expectAttachmentHref(href: string | null) {
  expect(href).toMatch(/^\/api\/attachments\/[0-9a-f-]+\/download$/);
}

export function textPayload(name: string, text: string): UploadPayload {
  return { name, mimeType: "text/plain", buffer: Buffer.from(text, "utf8") };
}
