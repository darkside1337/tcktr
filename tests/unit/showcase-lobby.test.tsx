import { createTranslator } from "use-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import arMessages from "@/messages/ar.json";
import enMessages from "@/messages/en.json";

const mocks = vi.hoisted(() => ({
  redirect: vi.fn(),
  getVerifiedClaims: vi.fn(),
  isDemoEnabled: vi.fn(),
  getDemoSignInHref: vi.fn(),
  locale: "en-GB" as "en-GB" | "ar-u-ca-gregory-nu-latn",
  cookieLocale: undefined as string | undefined,
  acceptLanguage: null as string | null,
}));

vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "tcktr_locale" && mocks.cookieLocale !== undefined
        ? { value: mocks.cookieLocale }
        : undefined,
  }),
  headers: async () => ({
    get: (name: string) =>
      name === "accept-language" ? mocks.acceptLanguage : null,
  }),
}));

vi.mock("next-intl", async () => {
  const { createTestTranslator } = await import("@/tests/support/i18n");
  return {
    useLocale: () => mocks.locale,
    useTranslations: (namespace?: string) => {
      const t = createTestTranslator(mocks.locale);
      return namespace
        ? (key: string, values?: Record<string, unknown>) =>
            t(`${namespace}.${key}` as never, values as never)
        : t;
    },
  };
});

vi.mock("@/lib/auth/server", () => ({
  getVerifiedClaims: mocks.getVerifiedClaims,
}));

vi.mock("@/lib/demo/config", () => ({
  isDemoEnabled: mocks.isDemoEnabled,
  isDemoUploadsEnabled: () => false,
}));

vi.mock("@/lib/demo/sign-in-link", () => ({
  getDemoSignInHref: mocks.getDemoSignInHref,
}));

vi.mock("@/lib/i18n/actions", () => ({
  setLocaleAction: vi.fn(),
}));

import HomePage from "@/app/page";
import requestConfig from "@/i18n/request";
import { createTestTranslator } from "@/tests/support/i18n";

const en = createTestTranslator("en-GB");
const ar = createTestTranslator("ar-u-ca-gregory-nu-latn");

function page(props: Record<string, string | string[] | undefined> = {}) {
  return HomePage({ searchParams: Promise.resolve(props) });
}

type ResolvedRequestConfig = {
  locale: string;
  messages: typeof enMessages;
};

async function resolveRequestConfig(): Promise<ResolvedRequestConfig> {
  const load = requestConfig as unknown as () => Promise<ResolvedRequestConfig>;
  return load();
}

function headerOf(html: string) {
  return html.match(/<header[^>]*>[\s\S]*?<\/header>/)?.[0] ?? "";
}

function footerOf(html: string) {
  return html.match(/<footer[^>]*>[\s\S]*?<\/footer>/)?.[0] ?? "";
}

function signInLinkOf(html: string) {
  return html.match(/<a[^>]*href="\/login"[^>]*>[\s\S]*?<\/a>/)?.[0] ?? "";
}

function projectNavsOf(html: string) {
  return Array.from(
    html.matchAll(/<nav[^>]*aria-label="Project links"[^>]*>[\s\S]*?<\/nav>/g),
    (match) => match[0],
  );
}

function selectionInputFor(html: string, value: string) {
  return html.match(new RegExp(`<input[^>]*value="${value}"[^>]*>`))?.[0] ?? "";
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("I18N_ARABIC_ENABLED", "0");
  mocks.redirect.mockImplementation((url: string) => {
    throw new Error(`redirect:${url}`);
  });
  mocks.getVerifiedClaims.mockResolvedValue(null);
  mocks.getDemoSignInHref.mockReturnValue(null);
  mocks.locale = "en-GB";
  mocks.cookieLocale = undefined;
  mocks.acceptLanguage = null;
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("showcase lobby /", () => {
  it("keeps the exact existing redirects when DEMO_ENABLED=0", async () => {
    mocks.isDemoEnabled.mockReturnValue(false);

    mocks.getVerifiedClaims.mockResolvedValue({ sub: "user-1" });
    await expect(page()).rejects.toThrow("redirect:/organisations");
    expect(mocks.redirect).toHaveBeenCalledWith("/organisations");

    mocks.getVerifiedClaims.mockResolvedValue(null);
    await expect(page()).rejects.toThrow("redirect:/login");
    expect(mocks.getDemoSignInHref).not.toHaveBeenCalled();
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

    // Ordered tour outline with the four approved stops on a desktop grid.
    expect(html).toContain('aria-label="Tour outline"');
    expect(html).toMatch(/<ol[^>]*aria-label="Tour outline"/);
    const outline =
      html.match(
        /<ol[^>]*aria-label="Tour outline"[^>]*>([\s\S]*?)<\/ol>/,
      )?.[0] ?? "";
    expect(outline.match(/<li/g)).toHaveLength(4);
    expect(outline).toContain("md:grid-cols-4");
    expect(outline).toContain("md:ps-4");
    expect(html).toContain("Reply as ");
    expect(html).toMatch(/<strong[^>]*>Maya<\/strong>/);
    expect(html).toContain(", the customer");
    expect(html).toMatch(/<strong[^>]*>Jordan<\/strong>/);
    expect(html).toContain(", support");
    expect(html).toContain("Return to ");
    expect(html).toContain("See ");
    expect(html).toMatch(/<strong[^>]*>Priya&#x27;s receipt<\/strong>/);
    expect(html).toContain(", the owner");
    expect(html).toContain("text-[19px] leading-[30px]");
    expect(html).not.toContain("text-balance text-[36px]");
    expect(html).toContain("[@media(max-width:720px)]:[&amp;_h2]:text-[19px]");
    expect(html).toContain("mb-2 inline-flex");
    expect(html).toContain("mt-2 mb-0 text-[13px]");
    expect(html).toContain("mt-6 grid w-full");
    expect(html).toContain("min-[901px]:pb-6");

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
      "Demo.lobby.signIn",
      "Demo.lobby.signInShort",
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
      "Demo.lobby.outline.stop3.tail",
      "Demo.lobby.outline.stop4.lead",
      "Demo.lobby.outline.stop4.strong",
      "Demo.lobby.outline.stop4.tail",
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

  it("hides the Sign in link when no DEMO_SIGN_IN_URL is configured", async () => {
    mocks.isDemoEnabled.mockReturnValue(true);
    mocks.getDemoSignInHref.mockReturnValue(null);

    const html = renderToStaticMarkup(await page());

    expect(mocks.getDemoSignInHref).toHaveBeenCalledTimes(1);
    expect(html).not.toContain('href="/login"');
    expect(html).not.toContain("Sign in to Tcktr");
    expect(html).not.toContain(">Sign in<");
  });

  it("renders the configured Sign in link same-tab with full desktop and compact phone labels", async () => {
    mocks.isDemoEnabled.mockReturnValue(true);
    mocks.getDemoSignInHref.mockReturnValue("/login");

    const html = renderToStaticMarkup(await page());
    const header = headerOf(html);
    const footer = footerOf(html);
    const link = signInLinkOf(html);

    expect(link).not.toBe("");
    expect(link).not.toContain("target=");
    expect(link).toContain('href="/login"');
    expect(link).toContain('aria-label="Sign in to Tcktr"');
    expect(link).toContain(
      '<span class="hidden min-[901px]:inline">Sign in to Tcktr</span>',
    );
    expect(link).toContain('<span class="min-[901px]:hidden">Sign in</span>');
    const svg = link.match(/<svg[^>]*>/)?.[0] ?? "";
    expect(svg).toContain('aria-hidden="true"');
    expect(svg).toContain("rtl:rotate-180");
    expect(header).toContain(link);
    expect(footer).not.toContain("/login");
    expect(footer).not.toContain("Sign in");
  });

  it("renders the Arabic Sign in copy with bidi-isolated Tcktr and RTL-mirrored arrow", async () => {
    mocks.isDemoEnabled.mockReturnValue(true);
    mocks.getDemoSignInHref.mockReturnValue("/login");
    mocks.locale = "ar-u-ca-gregory-nu-latn";

    const html = renderToStaticMarkup(await page());
    const link = signInLinkOf(html);
    const full = ar("Demo.lobby.signIn");
    const short = ar("Demo.lobby.signInShort");
    const isolated = full.replace("Tcktr", "\u2066Tcktr\u2069");

    expect(link).toContain(`aria-label="${isolated}"`);
    expect(link).toContain("تسجيل الدخول إلى");
    expect(link).toContain('<bdi dir="ltr">Tcktr</bdi>');
    expect(link).toContain(`>${short}</span>`);
    expect(link).not.toContain("Sign in");
    const svg = link.match(/<svg[^>]*>/)?.[0] ?? "";
    expect(svg).toContain('aria-hidden="true"');
    expect(svg).toContain("rtl:rotate-180");
  });

  it("shows the desktop divider only when the switcher or Sign in link is visible", async () => {
    mocks.isDemoEnabled.mockReturnValue(true);

    const bare = renderToStaticMarkup(await page());
    expect(headerOf(bare)).not.toContain("w-px");

    mocks.getDemoSignInHref.mockReturnValue("/login");
    const withSignIn = renderToStaticMarkup(await page());
    expect(headerOf(withSignIn)).toContain("w-px");
    expect(headerOf(withSignIn)).toContain("min-[901px]:block");

    mocks.getDemoSignInHref.mockReturnValue(null);
    vi.stubEnv("I18N_ARABIC_ENABLED", "1");
    const withSwitcher = renderToStaticMarkup(await page());
    expect(headerOf(withSwitcher)).toContain("w-px");
  });

  it("reuses LocaleSwitcher in the header only when language-switcher visibility is on", async () => {
    mocks.isDemoEnabled.mockReturnValue(true);
    vi.stubEnv("I18N_ARABIC_ENABLED", "1");
    mocks.locale = "ar-u-ca-gregory-nu-latn";

    const on = renderToStaticMarkup(await page());
    const header = headerOf(on);

    expect(header).toContain('role="radiogroup"');
    expect(header).toContain(`aria-label="${ar("Common.language.label")}"`);
    expect(header).toContain("English");
    expect(header).toContain("العربية");
    expect(selectionInputFor(header, "ar")).toContain("checked");
    expect(on.match(/role="radiogroup"/g)).toHaveLength(1);
    expect(footerOf(on)).not.toContain('role="radiogroup"');

    vi.stubEnv("I18N_ARABIC_ENABLED", "0");
    const off = renderToStaticMarkup(await page());
    expect(off).not.toContain('role="radiogroup"');
  });

  it("falls back to English lobby messages when the Arabic cookie is present but the flag is off", async () => {
    mocks.cookieLocale = "ar";
    mocks.acceptLanguage = "ar-MA,ar;q=0.9";
    vi.stubEnv("I18N_ARABIC_ENABLED", "0");

    const config = await resolveRequestConfig();
    expect(config.locale).toBe("en-GB");
    expect(config.messages).toBe(enMessages);
    const t = createTranslator({
      locale: config.locale as "en-GB",
      messages: config.messages,
    });
    const title = t("Demo.lobby.title" as never);
    expect(title).toBe(en("Demo.lobby.title"));
    expect(title).not.toBe(ar("Demo.lobby.title"));

    vi.stubEnv("I18N_ARABIC_ENABLED", "1");
    const arabicConfig = await resolveRequestConfig();
    expect(arabicConfig.locale).toBe("ar-u-ca-gregory-nu-latn");
    expect(arabicConfig.messages).toBe(arMessages);
  });

  it("renders one visible project nav per breakpoint with the phone copy ordered in the footer", async () => {
    mocks.isDemoEnabled.mockReturnValue(true);
    mocks.getDemoSignInHref.mockReturnValue("/login");
    vi.stubEnv("I18N_ARABIC_ENABLED", "1");

    const html = renderToStaticMarkup(await page());
    const header = headerOf(html);
    const footer = footerOf(html);
    const navs = projectNavsOf(html);

    expect(header).toContain("flex-wrap");
    expect(navs).toHaveLength(2);
    const [desktopNav, phoneNav] = navs;
    expect(header).toContain(desktopNav);
    expect(footer).toContain(phoneNav);
    expect(desktopNav).toContain("hidden min-[901px]:flex");
    expect(desktopNav).not.toContain("min-[901px]:hidden");
    expect(phoneNav).toContain("flex min-[901px]:hidden");
    expect(phoneNav).not.toContain("hidden min-[901px]:flex");
    expect(phoneNav).toContain("flex-wrap");

    for (const nav of navs) {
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
        expect(nav).toMatch(
          new RegExp(
            `<a[^>]*href="${href.replace(/[/.?&=]/g, "\\$&")}"[^>]*>${label}</a>`,
          ),
        );
      }
    }

    const brandIndex = header.indexOf('aria-label="Tcktr home"');
    const navIndex = header.indexOf(desktopNav);
    const dividerIndex = header.indexOf("w-px");
    const switcherIndex = header.indexOf('role="radiogroup"');
    const signInIndex = header.indexOf('href="/login"');
    expect(brandIndex).toBeGreaterThanOrEqual(0);
    expect(navIndex).toBeGreaterThan(brandIndex);
    expect(dividerIndex).toBeGreaterThan(navIndex);
    expect(switcherIndex).toBeGreaterThan(dividerIndex);
    expect(signInIndex).toBeGreaterThan(switcherIndex);

    const taglineIndex = footer.indexOf("Next.js 16 · Supabase");
    const footerNavIndex = footer.indexOf(phoneNav);
    const sourceIndex = footer.indexOf("View the source");
    expect(taglineIndex).toBeGreaterThanOrEqual(0);
    expect(footerNavIndex).toBeGreaterThan(taglineIndex);
    expect(sourceIndex).toBeGreaterThan(footerNavIndex);
    expect(footer).not.toContain("/login");
    expect(footer).not.toContain("Sign in");
  });

  it.each([
    ["busy", "All demos are busy"],
    ["paused", "The live demo is paused"],
    ["expired", "This workspace has expired"],
  ] as const)(
    "uses the shared header/footer shell for the %s state",
    async (state, title) => {
      mocks.isDemoEnabled.mockReturnValue(true);
      mocks.getDemoSignInHref.mockReturnValue("/login");
      vi.stubEnv("I18N_ARABIC_ENABLED", "1");

      const html = renderToStaticMarkup(await page({ demo: state }));
      const header = headerOf(html);
      const footer = footerOf(html);

      expect(html).toContain(title);
      expect(projectNavsOf(html)).toHaveLength(2);
      expect(header).toContain("hidden min-[901px]:flex");
      expect(header).toContain('role="radiogroup"');
      expect(header).toContain("w-px");
      expect(header).toContain('href="/login"');
      expect(header).toContain("Sign in to Tcktr");
      expect(footer).toContain("flex min-[901px]:hidden");
      expect(footer).not.toContain("/login");
      expect(footer).not.toContain("Sign in");
      const taglineIndex = footer.indexOf("Next.js 16 · Supabase");
      const footerNavIndex = footer.indexOf('aria-label="Project links"');
      const sourceIndex = footer.indexOf("View the source");
      expect(footerNavIndex).toBeGreaterThan(taglineIndex);
      expect(sourceIndex).toBeGreaterThan(footerNavIndex);

      const active = renderToStaticMarkup(await page());
      expect(headerOf(active)).toContain('role="radiogroup"');
      expect(footerOf(active)).toContain("flex min-[901px]:hidden");
    },
  );
});
