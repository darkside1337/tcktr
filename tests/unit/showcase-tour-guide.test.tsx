import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { TourGuide } from "@/components/showcase/tour-guide";
import { createTestTranslator } from "@/tests/support/i18n";

const en = createTestTranslator("en-GB");

describe("TourGuide", () => {
  it("renders an h2 title, four progress bars filled to the current step and the three slots", () => {
    const html = renderToStaticMarkup(
      <TourGuide
        step={2}
        stepLabel="Step 2 of 4 · Done"
        title="Jordan's reply and note are in"
        body="The public reply is on the ticket and the internal note is staff-only. Next, see Maya's view."
        aside={<button type="button">Skip tour</button>}
        checklist={
          <ol>
            <li>Assigned to yourself</li>
            <li>Replied publicly</li>
            <li>Added an internal note</li>
          </ol>
        }
        action={<button type="button">Continue as Maya</button>}
      />,
    );

    expect(html).toContain(`<section`);
    expect(html).toContain('aria-labelledby="tk-tour-title"');
    expect(html).toContain('data-step="2"');
    expect(html).toContain('id="tk-tour-title"');
    expect(html).toMatch(/<h2[^>]*id="tk-tour-title"[^>]*>/);
    expect(html).toMatch(/<h2[^>]*tabindex="-1"[^>]*>/);
    expect(html).toContain("Jordan&#x27;s reply and note are in");
    expect(html).toContain(en("Demo.tour.guided"));
    expect(html).toContain("Step 2 of 4 · Done");

    expect(html).toContain("flex-wrap");
    expect(html).toContain("max-[720px]:gap-x-1");
    expect(html).toContain("max-[720px]:sr-only");
    expect(html).toContain("max-[720px]:w-full");

    expect(html.match(/data-bar="/g)).toHaveLength(4);
    expect(html.match(/data-filled="true"/g)).toHaveLength(2);

    const title = html.indexOf("Jordan&#x27;s reply and note are in");
    const body = html.indexOf("The public reply is on the ticket");
    const checklist = html.indexOf("Assigned to yourself");
    const action = html.indexOf("Continue as Maya");
    const aside = html.indexOf("Skip tour");
    expect(aside).toBeGreaterThan(-1);
    expect(title).toBeGreaterThan(-1);
    expect(body).toBeGreaterThan(title);
    expect(checklist).toBeGreaterThan(body);
    expect(action).toBeGreaterThan(checklist);
    expect(action).toBeGreaterThan(body);
  });

  it("fills all four bars on step 4 and uses phone-stacked row classes", () => {
    const html = renderToStaticMarkup(
      <TourGuide
        step={4}
        stepLabel="Step 4 of 4"
        title="Priya sees the whole record"
        body="You are Priya, the owner. TCK-1046 now shows the work:"
      />,
    );

    expect(html).toContain('data-step="4"');
    expect(html.match(/data-filled="true"/g)).toHaveLength(4);
    expect(html).toContain("max-[720px]:flex-col");
    expect(html).toContain("max-[720px]:items-start");
    expect(html).not.toContain('role="status"');
  });

  it("renders exactly one polite visually hidden status region when status is truthy", () => {
    const html = renderToStaticMarkup(
      <TourGuide
        step={2}
        stepLabel="Step 2 of 4"
        title="Answer as support"
        body="You are Jordan, the agent."
        status="Step 2 of 4. Answer as support. 1 of 3 done."
      />,
    );

    expect(html.match(/role="status"/g)).toHaveLength(1);
    expect(html.match(/aria-live="polite"/g)).toHaveLength(1);
    expect(html).toMatch(
      /<p(?=[^>]*\brole="status")(?=[^>]*\baria-live="polite")(?=[^>]*\baria-atomic="true")(?=[^>]*\bclass="sr-only")[^>]*>Step 2 of 4\. Answer as support\. 1 of 3 done\.<\/p>/,
    );
    expect(html).not.toContain(
      'role="status" aria-live="polite" aria-atomic="true" class="sr-only"></p>',
    );
  });

  it("omits the status region when status is empty", () => {
    const html = renderToStaticMarkup(
      <TourGuide
        step={1}
        stepLabel="Step 1 of 4"
        title="Your turn"
        body="You are Maya, the customer."
        status=""
      />,
    );

    expect(html).not.toContain('role="status"');
    expect(html).not.toContain('aria-live="polite"');
  });
});
