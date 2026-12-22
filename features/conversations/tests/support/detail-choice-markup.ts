// Markup readers shared by the detail-choice render tests. They only parse
// rendered HTML, so each test's own expected values stay the separate witness.

// React escapes text and attribute values; the copy assertions read the
// rendered text, never the entity-encoded bytes.
export function text(html: string): string {
  return html
    .replaceAll("&#x27;", "'")
    .replaceAll("&quot;", '"')
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
}

// The radiogroup tiles each render one radio input. `name` narrows the result
// to one control; omit it to read every radio in the markup.
export function radioInputs(html: string, name?: string): string[] {
  const pattern = name
    ? new RegExp(`<input[^>]*type="radio"[^>]*name="${name}"[^>]*>`, "g")
    : /<input[^>]*type="radio"[^>]*>/g;
  return [...html.matchAll(pattern)].map((match) => match[0]);
}

export function inputValue(input: string): string {
  return /value="([^"]*)"/.exec(input)?.[1] ?? "";
}

export function tileValues(html: string): string[] {
  return radioInputs(html).map(inputValue);
}

export function tileLabels(html: string): string[] {
  return [...html.matchAll(/data-detail-choice-label[^>]*>([^<]*)</g)].map(
    (match) => text(match[1] ?? ""),
  );
}

export function checkedValue(inputs: string[]): string {
  const checked = inputs.find(
    (input) => /\bchecked=""?/.test(input) || /\schecked[\s>]/.test(input),
  );
  return checked ? inputValue(checked) : "";
}

export function disabledValues(inputs: string[]): string[] {
  return inputs.filter((input) => /\bdisabled=""/.test(input)).map(inputValue);
}

export function radiogroupTag(html: string): string {
  return /<div[^>]*role="radiogroup"[^>]*>/.exec(html)?.[0] ?? "";
}
