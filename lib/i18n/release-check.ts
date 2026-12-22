// Equal en/ar values are only acceptable when there is nothing to translate:
// brand names, the example slug, and strings made only of ICU placeholders,
// rich-text tags, digits and punctuation. Blank values are never acceptable:
// an empty leaf is a catalog defect, not an untranslatable string. Matching is
// case-sensitive so no lowercase word or slug slips through by accident.
export const RELEASE_ALLOWLIST = ["Tcktr", "Google", "northwind"] as const;

const ICU_PLACEHOLDER = /\{[^{}]*\}/g;
const RICH_TAG = /<\/?[A-Za-z][^<>]*>/g;
const UNICODE_LETTER = /\p{L}/u;

export function isAllowedEqualValue(value: string): boolean {
  // Whitespace-only values leave no letters after placeholder erasure, so they
  // must be rejected before the no-letter allow path.
  if (value.trim().length === 0) return false;
  if ((RELEASE_ALLOWLIST as readonly string[]).includes(value)) return true;
  // Only argument-only placeholders (`{name}`) are erased. Plural/select
  // bodies carry translatable copy, so they stay visible to the letter check;
  // the exact allowlist above is the only way an equal plural can pass.
  const visible = value.replace(ICU_PLACEHOLDER, "").replace(RICH_TAG, "");
  return !UNICODE_LETTER.test(visible);
}

type JsonObject = { [key: string]: unknown };

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function collectEqualStrings(
  en: unknown,
  ar: unknown,
  prefix: string,
  violations: string[],
): void {
  if (typeof en === "string") {
    // A missing or differently-typed Arabic value is a key-set/type parity
    // failure, not a release-check one: this gate only judges equal values.
    if (typeof ar === "string" && ar === en && !isAllowedEqualValue(en)) {
      violations.push(`${prefix}: Arabic equals English ${JSON.stringify(en)}`);
    }
    return;
  }
  if (!isObject(en)) return;
  for (const [key, child] of Object.entries(en)) {
    const childAr = isObject(ar) ? ar[key] : undefined;
    collectEqualStrings(
      child,
      childAr,
      prefix ? `${prefix}.${key}` : key,
      violations,
    );
  }
}

export function collectReleaseViolations(
  en: unknown,
  ar: unknown,
  parityExempt: Record<string, string>,
): string[] {
  const violations: string[] = [];
  for (const [namespace, until] of Object.entries(parityExempt)) {
    violations.push(
      `PARITY_EXEMPT must be empty for release: ${namespace} (exempt until ${until})`,
    );
  }
  collectEqualStrings(en, ar, "", violations);
  return violations;
}
