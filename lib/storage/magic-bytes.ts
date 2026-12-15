const TEXT_TYPES = new Set(["text/plain", "text/csv", "text/markdown"]);

function startsWith(bytes: Uint8Array, signature: readonly number[]): boolean {
  if (bytes.length < signature.length) {
    return false;
  }
  return signature.every((value, index) => bytes[index] === value);
}

function ascii(bytes: Uint8Array, offset: number, value: string): boolean {
  if (bytes.length < offset + value.length) {
    return false;
  }
  for (let index = 0; index < value.length; index += 1) {
    if (bytes[offset + index] !== value.charCodeAt(index)) {
      return false;
    }
  }
  return true;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const PDF_SIGNATURE = [0x25, 0x50, 0x44, 0x46, 0x2d];

function matchesBinary(contentType: string, bytes: Uint8Array): boolean {
  switch (contentType) {
    case "image/png":
      return startsWith(bytes, PNG_SIGNATURE);
    case "image/jpeg":
      return startsWith(bytes, [0xff, 0xd8, 0xff]);
    case "image/gif":
      return ascii(bytes, 0, "GIF87a") || ascii(bytes, 0, "GIF89a");
    case "image/webp":
      return (
        bytes.length >= 12 && ascii(bytes, 0, "RIFF") && ascii(bytes, 8, "WEBP")
      );
    case "application/pdf":
      return startsWith(bytes, PDF_SIGNATURE);
    default:
      return false;
  }
}

// Returns the length of the longest valid complete UTF-8 prefix that ends on a
// character boundary; an incomplete trailing multibyte sequence is ignored so
// a bounded prefix probe does not reject valid text cut mid-character.
function completeUtf8Prefix(bytes: Uint8Array): Uint8Array {
  let end = bytes.length;
  let continuation = 0;
  const start = Math.max(0, bytes.length - 4);
  for (let index = bytes.length - 1; index >= start; index -= 1) {
    const byte = bytes[index];
    if ((byte & 0xc0) === 0x80) {
      continuation += 1;
      continue;
    }
    let expected = 0;
    if (byte >= 0xf0 && byte <= 0xf4) expected = 3;
    else if (byte >= 0xe0 && byte <= 0xef) expected = 2;
    else if (byte >= 0xc2 && byte <= 0xdf) expected = 1;
    if (expected > continuation) {
      end = index;
    }
    break;
  }
  return bytes.subarray(0, end);
}

function matchesText(
  bytes: Uint8Array,
  trailingBytesTruncated: boolean,
): boolean {
  if (bytes.length === 0) {
    return false;
  }
  const candidate = trailingBytesTruncated ? completeUtf8Prefix(bytes) : bytes;
  if (candidate.length === 0) {
    return false;
  }
  let decoded: string;
  try {
    decoded = new TextDecoder("utf-8", { fatal: true }).decode(candidate);
  } catch {
    return false;
  }
  for (const character of decoded) {
    const code = character.codePointAt(0) ?? 0;
    if (code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d) {
      return false;
    }
    if (code === 0x7f) {
      return false;
    }
  }
  return true;
}

// Declared type must be allowed and the leading probe must match its signature
// (exact binary signatures) or be valid UTF-8 with only tab/newline/CR controls
// for text formats. `trailingBytesTruncated` is true only when the probe is a
// bounded range prefix of a larger object, so a multibyte character split at
// that boundary is allowed; a whole-object probe must end on a boundary.
export type MagicBytesOptions = {
  trailingBytesTruncated?: boolean;
};

export function matchesMagicBytes(
  contentType: string,
  bytes: Uint8Array,
  options?: MagicBytesOptions,
): boolean {
  if (!contentType) {
    return false;
  }
  if (TEXT_TYPES.has(contentType)) {
    return matchesText(bytes, options?.trailingBytesTruncated === true);
  }
  const allowedBinary = new Set([
    "image/png",
    "image/jpeg",
    "image/webp",
    "image/gif",
    "application/pdf",
  ]);
  if (!allowedBinary.has(contentType)) {
    return false;
  }
  return matchesBinary(contentType, bytes);
}
