// Test-only pseudo-expansion catalog for the `pseudo-rtl` locale. It makes
// English strings longer and visibly accented so RTL layout and overflow bugs
// surface before real Arabic translations exist. ICU placeholders are copied
// verbatim so the expanded catalog still parses and renders.

const ACCENTED: Record<string, string> = {
  a: "á",
  b: "ƀ",
  c: "ç",
  d: "ð",
  e: "é",
  f: "ƒ",
  g: "ĝ",
  h: "ĥ",
  i: "í",
  j: "ĵ",
  k: "ķ",
  l: "ļ",
  m: "ɱ",
  n: "ñ",
  o: "ó",
  p: "þ",
  q: "ɋ",
  r: "ŕ",
  s: "š",
  t: "ţ",
  u: "ú",
  v: "ṽ",
  w: "ŵ",
  x: "ẋ",
  y: "ý",
  z: "ž",
};

const VOWELS = new Set(["a", "e", "i", "o", "u"]);

function expandLiteral(literal: string): string {
  let output = "";
  for (const char of literal) {
    const lower = char.toLowerCase();
    const accented = ACCENTED[lower];
    if (!accented) {
      output += char;
      continue;
    }
    const mapped = char === lower ? accented : accented.toUpperCase();
    // Doubling vowels grows the string by roughly a third, the usual
    // pseudo-locale expansion, without touching digits or punctuation.
    output += VOWELS.has(lower) ? mapped + mapped : mapped;
  }
  return output;
}

// ICU treats an apostrophe as the start of a quoted literal only before
// syntax characters; elsewhere it is an ordinary apostrophe (e.g. "You've").
function startsQuote(text: string, index: number): boolean {
  const next = text[index + 1];
  return next === "{" || next === "}" || next === "#" || next === "'";
}

function findQuoteEnd(text: string, start: number): number {
  let index = start + 1;
  while (index < text.length) {
    if (text[index] === "'") {
      if (text[index + 1] === "'") {
        index += 2;
        continue;
      }
      return index + 1;
    }
    index += 1;
  }
  return text.length;
}

function findClosingBrace(text: string, start: number): number {
  let depth = 0;
  let index = start;
  while (index < text.length) {
    const char = text[index];
    if (char === "'" && startsQuote(text, index)) {
      index = findQuoteEnd(text, index);
      continue;
    }
    if (char === "{") {
      depth += 1;
    } else if (char === "}") {
      depth -= 1;
      if (depth === 0) return index;
    }
    index += 1;
  }
  return -1;
}

export function pseudoExpandText(text: string): string {
  let output = "";
  let index = 0;

  while (index < text.length) {
    const char = text[index];
    if (char === "'" && startsQuote(text, index)) {
      const end = findQuoteEnd(text, index);
      output += text.slice(index, end);
      index = end;
      continue;
    }
    if (char === "{") {
      const end = findClosingBrace(text, index);
      if (end === -1) {
        output += expandLiteral(text.slice(index));
        break;
      }
      output += text.slice(index, end + 1);
      index = end + 1;
      continue;
    }

    let end = index;
    while (
      end < text.length &&
      text[end] !== "{" &&
      !(text[end] === "'" && startsQuote(text, end))
    ) {
      end += 1;
    }
    output += expandLiteral(text.slice(index, end));
    index = end;
  }

  return output;
}

export function createPseudoMessages<T>(messages: T): T {
  if (typeof messages === "string") {
    return pseudoExpandText(messages) as T;
  }
  if (Array.isArray(messages)) {
    return messages.map((value) => createPseudoMessages(value)) as T;
  }
  if (messages !== null && typeof messages === "object") {
    return Object.fromEntries(
      Object.entries(messages).map(([key, value]) => [
        key,
        createPseudoMessages(value),
      ]),
    ) as T;
  }
  return messages;
}
