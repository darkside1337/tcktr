import { expect, type Locator, type Page } from "@playwright/test";

// M3's English-leak scan (plan §4). It collects visible text plus the
// attributes a screen reader announces, then fails on Latin words outside a
// reviewed allowlist. The allowlist is heuristic on purpose: each PR reviews
// the entries it adds instead of the helper guessing brand names.

export type EnglishLeakOptions = {
  allow?: Array<string | RegExp>;
  // Scope the scan to a subtree when only part of the screen has been
  // translated yet (a slice's own surface inside a later-slice screen).
  root?: Locator;
  // Selectors whose content belongs to a later slice and is still English.
  // Used sparingly and reviewed in the PR: the customer thread renders audit
  // event lines that the audit slice owns.
  exclude?: string[];
};

type Entry = { source: string; text: string };

type CollectOptions = { exclude: string[] };

const DEFAULT_ALLOW: Array<string | RegExp> = [
  /Tcktr/g,
  /Google/g,
  /TCK-\d+/g,
  /[\w.+-]+@[\w-]+\.[\w.-]+/g,
  /https?:\/\/[^\s]+/g,
];

// Latin words of two or more letters are the signal; a lone monogram, digit or
// punctuation mark is not English copy.
const LATIN_WORD = /[A-Za-z]{2,}/;

async function collect(
  root: Locator,
  options: CollectOptions,
): Promise<Entry[]> {
  return root.evaluate(
    (scope, { exclude }) => {
      const entries: { source: string; text: string }[] = [];
      const excludedSelector = [
        "bdi",
        "[data-user-content]",
        "script",
        "style",
        "noscript",
        ...exclude,
      ].join(", ");
      // Only non-copy containers and explicit user-content slots are skipped.
      // `dir=auto`/`dir=ltr` are bidi hints, not a statement that the content is
      // user text: translated headings and notices use them too, so skipping
      // them would hide exactly the English leaks this scan exists to catch.
      const isExcluded = (element: Element | null) =>
        element?.closest(excludedSelector) !== null;

      const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
      let node: Node | null;
      while ((node = walker.nextNode())) {
        const text = node.textContent?.trim();
        if (!text || isExcluded(node.parentElement)) continue;
        entries.push({ source: "text", text });
      }

      for (const attribute of ["aria-label", "title", "alt", "placeholder"]) {
        // The scope element is not its own descendant, so a scoped scan would
        // otherwise miss an English leak on the root's own attribute.
        const elements: Element[] = [
          ...(scope.hasAttribute(attribute) ? [scope] : []),
          ...scope.querySelectorAll(`[${attribute}]`),
        ];
        for (const element of elements) {
          if (isExcluded(element)) continue;
          const text = element.getAttribute(attribute)?.trim();
          if (text) entries.push({ source: attribute, text });
        }
      }

      return entries;
    },
    { exclude: options.exclude },
  );
}

function stripAllowed(text: string, allow: Array<string | RegExp>): string {
  let result = text;
  for (const entry of allow) {
    if (typeof entry === "string") {
      result = result.split(entry).join(" ");
      continue;
    }
    const flags = entry.flags.includes("g") ? entry.flags : `${entry.flags}g`;
    result = result.replace(new RegExp(entry.source, flags), " ");
  }
  return result;
}

export async function expectNoEnglishLeak(
  page: Page,
  options: EnglishLeakOptions = {},
): Promise<void> {
  const allow = [...DEFAULT_ALLOW, ...(options.allow ?? [])];
  const entries = await collect(options.root ?? page.locator("body"), {
    exclude: options.exclude ?? [],
  });
  const leaks = entries
    .map((entry) => ({
      ...entry,
      remainder: stripAllowed(entry.text, allow),
    }))
    .filter((entry) => LATIN_WORD.test(entry.remainder))
    .map((entry) => `${entry.source}: ${entry.text}`);

  expect(leaks, "English copy leaked into the Arabic UI").toEqual([]);
}
