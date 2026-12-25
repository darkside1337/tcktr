import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  redirect: vi.fn(),
  getVerifiedClaims: vi.fn(),
  isDemoEnabled: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
}));

vi.mock("@/lib/auth/server", () => ({
  getVerifiedClaims: mocks.getVerifiedClaims,
}));

vi.mock("@/lib/demo/config", () => ({
  isDemoEnabled: mocks.isDemoEnabled,
  isDemoUploadsEnabled: () => false,
}));

import HomePage from "@/app/page";
import { createTestTranslator } from "@/tests/support/i18n";

const en = createTestTranslator("en-GB");
const ar = createTestTranslator("ar-u-ca-gregory-nu-latn");

function page(props: Record<string, string | string[] | undefined> = {}) {
  return HomePage({ searchParams: Promise.resolve(props) });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.redirect.mockImplementation((url: string) => {
    throw new Error(`redirect:${url}`);
  });
  mocks.getVerifiedClaims.mockResolvedValue(null);
});

describe("showcase lobby /", () => {
  it("keeps the exact existing redirects when DEMO_ENABLED=0", async () => {
    mocks.isDemoEnabled.mockReturnValue(false);

    mocks.getVerifiedClaims.mockResolvedValue({ sub: "user-1" });
    await expect(page()).rejects.toThrow("redirect:/organisations");
    expect(mocks.redirect).toHaveBeenCalledWith("/organisations");

    mocks.getVerifiedClaims.mockResolvedValue(null);
    await expect(page()).rejects.toThrow("redirect:/login");
  });

  it("renders SH-01/SH-02 lobby copy, real links, ordered outline and the single POST CTA", async () => {
    mocks.isDemoEnabled.mockReturnValue(true);
    const html = renderToStaticMarkup(await page());

    expect(html).toMatch(
      /<h1[^>]*>Try a real helpdesk in ninety seconds\.<\/h1>/,
    );
    expect(html).toContain("Live demo · no sign-up");
    expect(html).toContain(
      "You are Maya, Jordan and Priya in one private, seeded workspace. Reply as a customer, answer as support, then switch back and see what Maya never receives.",
    );
    expect(html).toContain("Every visit gets a fresh, temporary workspace.");

    // One primary CTA, only a real POST form; never an anchor.
    expect(html.match(/Take the 90-second tour/g)).toHaveLength(1);
    expect(html).toMatch(
      /<form[^>]*action="\/api\/demo\/start"[^>]*method="post"/,
    );
    expect(html).toMatch(
      /<form[^>]*action="\/api\/demo\/start"[^>]*>[\s\S]*?<button[^>]*type="submit"[^>]*>Take the 90-second tour<\/button>/,
    );
    expect(html).not.toMatch(/<a[^>]*>Take the 90-second tour<\/a>/);

    // Real destinations for every project link and the source repository.
    expect(html).toContain('aria-label="Project links"');
    for (const [label, href] of [
      [
        "Architecture",
        "https://github.com/darkside1337/tcktr/blob/main/docs/ARCHITECTURE.md",
      ],
      ["Tests", "https://github.com/darkside1337/tcktr/tree/main/features"],
      [
        "ADRs",
        "https://github.com/darkside1337/tcktr/blob/main/docs/adr/README.md",
      ],
      ["Design system", "/design-system"],
    ]) {
      expect(html).toMatch(
        new RegExp(
          `<a[^>]*href="${href.replace(/[/.?&=]/g, "\\$&")}"[^>]*>${label}</a>`,
        ),
      );
    }
    expect(html).toMatch(
      /<a[^>]*href="https:\/\/github\.com\/darkside1337\/tcktr"[^>]*>.*?View the source/s,
    );
    expect(html).toMatch(/<a[^>]*aria-label="Tcktr home"[^>]*href="\/"/);

    // Ordered tour outline with the three approved stops.
    expect(html).toContain('aria-label="Tour outline"');
    expect(html).toMatch(/<ol[^>]*aria-label="Tour outline"/);
    expect(
      html
        .match(/<ol[^>]*aria-label="Tour outline"[^>]*>([\s\S]*?)<\/ol>/)?.[1]
        ?.match(/<li/g),
    ).toHaveLength(3);
    expect(html).toContain("Reply as ");
    expect(html).toMatch(/<strong[^>]*>Maya<\/strong>/);
    expect(html).toContain(", the customer");
    expect(html).toMatch(/<strong[^>]*>Jordan<\/strong>/);
    expect(html).toContain(", support");
    expect(html).toMatch(/<strong[^>]*>See what Maya can&#x27;t\.<\/strong>/);
    expect(html).toContain("text-[19px] leading-[30px]");
    expect(html).not.toContain("text-balance text-[36px]");
    expect(html).toContain("[@media(max-width:720px)]:[&amp;_h2]:text-[19px]");
    expect(html).toContain("mb-2 inline-flex");
    expect(html).toContain("mt-2 mb-0 text-[13px]");
    expect(html).toContain("mt-6 grid w-full");
    expect(html).toContain("md:pb-6");

    // Proof cards and cleanup wording.
    for (const copy of [
      "Real sessions",
      "Every persona is a separate Supabase Auth user with a real session. Nothing here is mocked.",
      "Enforced in the database",
      "Row-level security decides which rows each session can read. Internal notes never reach the customer&#x27;s browser.",
      "Disposable by design",
      "Fresh identities and an organisation per visit; retired on Reset, Exit or expiry and removed by the cleanup sweep.",
    ]) {
      expect(html).toContain(copy);
    }

    // Skip link is the first anchor and targets the main landmark.
    expect(html).toMatch(
      /^<div[^>]*><a[^>]*href="#main"[^>]*>Skip to main content<\/a>/,
    );
    expect(html).toContain('id="main"');
    expect(html).toContain("min-h-11");
  });

  it.each([
    [
      "busy",
      "All demos are busy",
      "Every live workspace is private while it runs. Try again in a short while.",
    ],
    [
      "paused",
      "The live demo is paused",
      "The public sandbox is switched off right now. The architecture, tests and design system are still open.",
    ],
    [
      "expired",
      "This workspace has expired",
      "Demo workspaces are short-lived. Start a fresh one to continue the tour.",
    ],
  ])(
    "renders the approved %s StateSurface on /?demo=%s",
    async (state, title, body) => {
      mocks.isDemoEnabled.mockReturnValue(true);
      const html = renderToStaticMarkup(await page({ demo: state }));

      expect(html).toMatch(new RegExp(`<h1[^>]*>${title}</h1>`));
      expect(html).toContain(body);
      expect(html).toContain('aria-label="Project links"');
      expect(html).toContain("Skip to main content");
      expect(html).toContain("text-[36px] leading-[44px]");
      expect(html).toContain("max-w-[560px] px-6 py-12 md:px-12");
      expect(html).toContain("[&amp;&gt;p:first-of-type]:text-[19px]");
      expect(html).toContain("[&amp;&gt;div]:mt-8");
      expect(html).toContain("[&amp;&gt;p:first-of-type]:max-w-none");
      expect(html).toContain("[&amp;&gt;div+p]:mt-6");
    },
  );

  it("keeps busy and paused states free of any provisioning CTA", async () => {
    mocks.isDemoEnabled.mockReturnValue(true);

    const busy = renderToStaticMarkup(await page({ demo: "busy" }));
    expect(busy).toContain("New workspaces open as others finish or expire.");
    expect(busy).toContain("Try again");
    expect(busy).not.toContain("/api/demo/start");

    const paused = renderToStaticMarkup(await page({ demo: "paused" }));
    expect(busy).not.toContain("w-[calc(100%+2rem)]");
    expect(paused).toContain("[&amp;&gt;p:first-of-type]:w-[calc(100%+2rem)]");
    expect(paused).toContain(
      "The live trial returns when the sandbox is switched back on.",
    );
    expect(paused).toContain('href="/design-system"');
    expect(paused).toContain(
      'href="https://github.com/darkside1337/tcktr/blob/main/docs/ARCHITECTURE.md"',
    );
    expect(paused.match(/border-control/g)?.length).toBeGreaterThanOrEqual(2);
    expect(paused).not.toContain("border-transparent bg-secondary");
    expect(paused).not.toContain("/api/demo/start");
  });

  it("offers a fresh POST-only start from the expired state", async () => {
    mocks.isDemoEnabled.mockReturnValue(true);
    const html = renderToStaticMarkup(await page({ demo: "expired" }));

    expect(html).toContain("Nothing from the expired workspace is kept.");
    expect(html).not.toContain("w-[calc(100%+2rem)]");
    expect(html).toMatch(
      /<form[^>]*action="\/api\/demo\/start"[^>]*method="post"[^>]*>[\s\S]*?<button[^>]*type="submit"[^>]*>Start a fresh tour<\/button>/,
    );
  });

  it("ships every new Demo lobby/state key in real Arabic", () => {
    for (const key of [
      "Demo.lobby.skip",
      "Demo.lobby.homeLabel",
      "Demo.lobby.navLabel",
      "Demo.lobby.nav.architecture",
      "Demo.lobby.nav.tests",
      "Demo.lobby.nav.adrs",
      "Demo.lobby.nav.designSystem",
      "Demo.lobby.eyebrow",
      "Demo.lobby.title",
      "Demo.lobby.lead",
      "Demo.lobby.cta",
      "Demo.lobby.caption",
      "Demo.lobby.outlineLabel",
      "Demo.lobby.outline.stop1.lead",
      "Demo.lobby.outline.stop1.strong",
      "Demo.lobby.outline.stop1.tail",
      "Demo.lobby.outline.stop2.lead",
      "Demo.lobby.outline.stop2.strong",
      "Demo.lobby.outline.stop2.tail",
      "Demo.lobby.outline.stop3.lead",
      "Demo.lobby.outline.stop3.strong",
      "Demo.lobby.proof.label",
      "Demo.lobby.proof.realSessions.title",
      "Demo.lobby.proof.realSessions.body",
      "Demo.lobby.proof.enforced.title",
      "Demo.lobby.proof.enforced.body",
      "Demo.lobby.proof.disposable.title",
      "Demo.lobby.proof.disposable.body",
      "Demo.lobby.footer.tagline",
      "Demo.lobby.footer.source",
      "Demo.states.busy.title",
      "Demo.states.busy.body",
      "Demo.states.busy.note",
      "Demo.states.busy.retry",
      "Demo.states.paused.title",
      "Demo.states.paused.body",
      "Demo.states.paused.note",
      "Demo.states.paused.designSystem",
      "Demo.states.paused.architecture",
      "Demo.states.expired.title",
      "Demo.states.expired.body",
      "Demo.states.expired.note",
      "Demo.states.expired.start",
    ] as const) {
      expect(ar(key).trim().length, key).toBeGreaterThan(0);
      expect(ar(key), key).not.toBe(en(key));
    }
  });
});
