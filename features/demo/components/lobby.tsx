import Link from "next/link";
import { cn } from "cn";
import { ArrowRight } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { AccessLedger } from "@/components/showcase/access-ledger";
import { ProofItem } from "@/components/showcase/proof-item";
import { TourStop } from "@/components/showcase/tour-stop";
import { StateSurface } from "@/components/shared/state-surface";
import { TcktrLogo } from "@/components/shared/tcktr-logo";
import { LocaleSwitcher } from "@/components/shared/locale-switcher";
import { Button, buttonVariants } from "@/components/ui/button";
import { isLanguageSwitcherVisible } from "@/i18n/server-config";
import { isolateLtr, LtrIsolate } from "@/lib/i18n/bidi";
import { appLocaleFromIntlLocaleStrict, isRtlLocale } from "@/lib/i18n/locale";

export type LobbyUnavailableState = "busy" | "paused" | "expired";

const ARCHITECTURE_HREF =
  "https://github.com/darkside1337/tcktr/blob/main/docs/ARCHITECTURE.md";
const TESTS_HREF = "https://github.com/darkside1337/tcktr/tree/main/features";
const ADRS_HREF =
  "https://github.com/darkside1337/tcktr/blob/main/docs/adr/README.md";
const SOURCE_HREF = "https://github.com/darkside1337/tcktr";

export function parseLobbyState(
  value: string | string[] | undefined,
): LobbyUnavailableState | null {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw === "busy" || raw === "paused" || raw === "expired" ? raw : null;
}

function BrandLockup() {
  return (
    <>
      <TcktrLogo
        arrangement="horizontal"
        treatment="reverse"
        width={70}
        decorative
        className="hidden h-7 w-auto dark:block min-[901px]:h-[30px]"
      />
      <TcktrLogo
        arrangement="horizontal"
        treatment="primary"
        width={70}
        decorative
        className="block h-7 w-auto dark:hidden min-[901px]:h-[30px]"
      />
    </>
  );
}

function isolateBrandText(text: string, rtl: boolean) {
  return rtl ? text.replace("Tcktr", isolateLtr("Tcktr")) : text;
}

function SignInLabel({ text, rtl }: { text: string; rtl: boolean }) {
  if (!rtl) return <>{text}</>;
  const brandIndex = text.indexOf("Tcktr");
  if (brandIndex === -1) return <>{text}</>;
  const brand = text.slice(brandIndex, brandIndex + "Tcktr".length);
  return (
    <>
      {text.slice(0, brandIndex)}
      <LtrIsolate>{brand}</LtrIsolate>
      {text.slice(brandIndex + brand.length)}
    </>
  );
}

function ProjectLinksNav({ variant }: { variant: "desktop" | "phone" }) {
  const t = useTranslations();
  const links = [
    {
      label: t("Demo.lobby.nav.architecture"),
      href: ARCHITECTURE_HREF,
    },
    { label: t("Demo.lobby.nav.tests"), href: TESTS_HREF },
    { label: t("Demo.lobby.nav.adrs"), href: ADRS_HREF },
    { label: t("Demo.lobby.nav.designSystem"), href: "/design-system" },
  ];
  const desktop = variant === "desktop";

  return (
    <nav
      aria-label={t("Demo.lobby.navLabel")}
      className={
        desktop
          ? "hidden min-[901px]:flex min-[901px]:ms-auto min-[901px]:items-center min-[901px]:gap-6"
          : "flex min-[901px]:hidden flex-wrap items-center gap-x-4 gap-y-0"
      }
    >
      {links.map((link) => (
        <Link
          key={link.href}
          href={link.href}
          className={
            desktop
              ? "inline-flex min-h-9 min-w-0 items-center rounded-md text-[13px] leading-5 font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              : "inline-flex min-h-11 min-w-11 items-center rounded-md text-[13px] leading-5 font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          }
        >
          {link.label}
        </Link>
      ))}
    </nav>
  );
}

function SignInLink({ href, rtl }: { href: string; rtl: boolean }) {
  const t = useTranslations();
  const fullLabel = t("Demo.lobby.signIn");
  const shortLabel = t("Demo.lobby.signInShort");

  return (
    <Link
      href={href}
      aria-label={isolateBrandText(fullLabel, rtl)}
      className="inline-flex min-h-11 min-w-11 shrink-0 items-center gap-1 rounded-md text-[13px] leading-5 font-medium text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      <span className="hidden min-[901px]:inline">
        <SignInLabel text={fullLabel} rtl={rtl} />
      </span>
      <span className="min-[901px]:hidden">{shortLabel}</span>
      <ArrowRight aria-hidden="true" className="size-3.5 rtl:rotate-180" />
    </Link>
  );
}

function LobbyHeader({
  signInHref,
  locale,
  rtl,
  switcherVisible,
}: {
  signInHref: string | null;
  locale: ReturnType<typeof appLocaleFromIntlLocaleStrict>;
  rtl: boolean;
  switcherVisible: boolean;
}) {
  const t = useTranslations();
  const hasUtility = switcherVisible || signInHref !== null;

  return (
    <header className="mx-auto flex w-[calc(100%-3rem)] max-w-[1280px] flex-none flex-wrap items-center justify-between gap-x-3 gap-y-2 py-2 min-[901px]:h-[72px] min-[901px]:w-[calc(100%-10rem)] min-[901px]:flex-nowrap min-[901px]:gap-6 min-[901px]:py-0">
      <Link
        href="/demo"
        aria-label={t("Demo.lobby.homeLabel")}
        dir="ltr"
        className="inline-flex min-h-11 shrink-0 items-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        <BrandLockup />
      </Link>
      <ProjectLinksNav variant="desktop" />
      {hasUtility ? (
        <span
          aria-hidden="true"
          className="hidden h-5 w-px flex-none bg-border min-[901px]:block"
        />
      ) : null}
      {switcherVisible ? (
        <LocaleSwitcher locale={locale} label={t("Common.language.label")} />
      ) : null}
      {signInHref !== null ? <SignInLink href={signInHref} rtl={rtl} /> : null}
    </header>
  );
}

function LobbyFooter() {
  const t = useTranslations();

  return (
    <footer className="mx-auto flex w-[calc(100%-3rem)] max-w-[1280px] flex-none flex-col items-start gap-3 border-t border-border py-4 pb-6 min-[901px]:w-[calc(100%-10rem)] min-[901px]:flex-row min-[901px]:items-center min-[901px]:justify-between min-[901px]:gap-6 min-[901px]:py-4 min-[901px]:pb-6">
      <p className="m-0 text-[13px] leading-5 text-muted-foreground">
        {t("Demo.lobby.footer.tagline")}
      </p>
      <ProjectLinksNav variant="phone" />
      <a
        href={SOURCE_HREF}
        className="inline-flex min-h-11 min-w-11 items-center gap-1 text-[13px] leading-5 font-medium text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus min-[901px]:min-h-6 min-[901px]:min-w-0"
      >
        {t("Demo.lobby.footer.source")}
        <ArrowRight aria-hidden="true" className="size-3.5 rtl:rotate-180" />
      </a>
    </footer>
  );
}

function LobbyShell({
  children,
  mainClassName,
  signInHref,
}: {
  children: React.ReactNode;
  mainClassName?: string;
  signInHref: string | null;
}) {
  const t = useTranslations();
  const intlLocale = useLocale();
  const locale = appLocaleFromIntlLocaleStrict(intlLocale);
  const rtl = isRtlLocale(intlLocale);
  const switcherVisible = isLanguageSwitcherVisible();

  return (
    <div className="flex min-h-svh flex-col bg-background text-foreground">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:start-4 focus:z-50 focus:rounded-md focus:bg-card focus:px-4 focus:py-2 focus:text-sm focus:text-foreground focus:outline-2 focus:outline-offset-2 focus:outline-ring"
      >
        {t("Demo.lobby.skip")}
      </a>
      <LobbyHeader
        signInHref={signInHref}
        locale={locale}
        rtl={rtl}
        switcherVisible={switcherVisible}
      />
      <main
        id="main"
        className={`mx-auto flex w-[calc(100%-3rem)] max-w-[1280px] flex-1 flex-col gap-6 py-2 pb-6 md:w-[calc(100%-10rem)] md:justify-center md:gap-10 md:py-6 ${mainClassName ?? ""}`}
      >
        {children}
      </main>
      <LobbyFooter />
    </div>
  );
}

export function Lobby({ signInHref }: { signInHref: string | null }) {
  const t = useTranslations();
  const outline = [
    {
      num: "01",
      lead: t("Demo.lobby.outline.stop1.lead"),
      strong: t("Demo.lobby.outline.stop1.strong"),
      tail: t("Demo.lobby.outline.stop1.tail"),
    },
    {
      num: "02",
      lead: t("Demo.lobby.outline.stop2.lead"),
      strong: t("Demo.lobby.outline.stop2.strong"),
      tail: t("Demo.lobby.outline.stop2.tail"),
    },
    {
      num: "03",
      lead: t("Demo.lobby.outline.stop3.lead"),
      strong: t("Demo.lobby.outline.stop3.strong"),
      tail: t("Demo.lobby.outline.stop3.tail"),
    },
    {
      num: "04",
      lead: t("Demo.lobby.outline.stop4.lead"),
      strong: t("Demo.lobby.outline.stop4.strong"),
      tail: t("Demo.lobby.outline.stop4.tail"),
    },
  ];

  return (
    <LobbyShell signInHref={signInHref}>
      <section
        aria-labelledby="lobby-title"
        className="grid w-full items-center gap-6 md:grid-cols-[minmax(0,1fr)_520px] md:gap-16"
      >
        <div className="flex min-w-0 flex-col items-start">
          <p className="mb-2 inline-flex items-center gap-2 text-[13px] leading-5 font-medium text-muted-foreground md:mb-4">
            <span
              aria-hidden="true"
              className="size-1.5 flex-none rounded-full bg-success"
            />
            <span>{t("Demo.lobby.eyebrow")}</span>
          </p>
          <h1
            id="lobby-title"
            className="m-0 max-w-[590px] text-[36px] leading-[44px] font-semibold text-foreground"
          >
            {t("Demo.lobby.title")}
          </h1>
          <p className="mt-4 mb-0 max-w-[590px] text-[19px] leading-[30px] text-muted-foreground">
            {t("Demo.lobby.lead")}
          </p>
          <form
            action="/demo/api/start"
            method="post"
            className="mt-6 flex w-full flex-col items-stretch gap-3 md:w-auto md:flex-row md:items-center"
          >
            <Button
              type="submit"
              className="h-11 w-full px-5 text-[15px] leading-6 md:w-auto"
            >
              {t("Demo.lobby.cta")}
            </Button>
          </form>
          <p className="mt-2 mb-0 text-[13px] leading-5 text-muted-foreground md:mt-4">
            {t("Demo.lobby.caption")}
          </p>
          <ol
            aria-label={t("Demo.lobby.outlineLabel")}
            className="mt-6 grid w-full list-none grid-cols-1 gap-3 border-t border-border p-0 pt-4 min-[560px]:grid-cols-2 md:mt-8 md:grid-cols-4 md:gap-4 md:ps-4"
          >
            {outline.map((stop) => (
              <li key={stop.num} className="block min-w-0">
                <TourStop
                  num={stop.num}
                  lead={stop.lead}
                  strong={stop.strong}
                  tail={stop.tail}
                />
              </li>
            ))}
          </ol>
        </div>
        <div className="min-w-0 [@media(max-width:720px)]:[&_h2]:text-[19px] [@media(max-width:720px)]:[&_h2]:leading-[30px]">
          <AccessLedger />
        </div>
      </section>
      <section
        aria-label={t("Demo.lobby.proof.label")}
        className="grid w-full gap-6 border-t border-border pt-6 md:grid-cols-3 md:gap-10"
      >
        <ProofItem
          title={t("Demo.lobby.proof.realSessions.title")}
          body={t("Demo.lobby.proof.realSessions.body")}
        />
        <ProofItem
          title={t("Demo.lobby.proof.enforced.title")}
          body={t("Demo.lobby.proof.enforced.body")}
        />
        <ProofItem
          title={t("Demo.lobby.proof.disposable.title")}
          body={t("Demo.lobby.proof.disposable.body")}
        />
      </section>
    </LobbyShell>
  );
}

export function LobbyUnavailable({
  state,
  signInHref,
}: {
  state: LobbyUnavailableState;
  signInHref: string | null;
}) {
  const t = useTranslations();
  const surfaceClassName =
    "max-w-[560px] px-6 py-12 md:px-12 [&>p:first-of-type]:max-w-none [&>p:first-of-type]:text-[19px] [&>p:first-of-type]:leading-[30px] [&>div]:mt-8 [&>div+p]:mt-6";
  const pausedSurfaceClassName = cn(
    surfaceClassName,
    "[&>p:first-of-type]:w-[calc(100%+2rem)]",
  );
  const pausedActionClassName = cn(
    buttonVariants({ variant: "secondary" }),
    "h-11 border-control max-md:w-full",
  );

  if (state === "busy") {
    return (
      <LobbyShell
        signInHref={signInHref}
        mainClassName="items-center justify-center"
      >
        <div className="w-full">
          <StateSurface
            size="page"
            icon="alert"
            title={t("Demo.states.busy.title")}
            explanation={t("Demo.states.busy.body")}
            note={t("Demo.states.busy.note")}
            className={surfaceClassName}
            actions={
              <Link
                href="/demo"
                className={buttonVariants({
                  className: "h-11 max-md:w-full",
                })}
              >
                {t("Demo.states.busy.retry")}
              </Link>
            }
          />
        </div>
      </LobbyShell>
    );
  }

  if (state === "paused") {
    return (
      <LobbyShell
        signInHref={signInHref}
        mainClassName="items-center justify-center"
      >
        <div className="w-full">
          <StateSurface
            size="page"
            icon="alert"
            title={t("Demo.states.paused.title")}
            explanation={t("Demo.states.paused.body")}
            note={t("Demo.states.paused.note")}
            className={pausedSurfaceClassName}
            actions={
              <>
                <Link href="/design-system" className={pausedActionClassName}>
                  {t("Demo.states.paused.designSystem")}
                </Link>
                <a href={ARCHITECTURE_HREF} className={pausedActionClassName}>
                  {t("Demo.states.paused.architecture")}
                </a>
              </>
            }
          />
        </div>
      </LobbyShell>
    );
  }

  return (
    <LobbyShell
      signInHref={signInHref}
      mainClassName="items-center justify-center"
    >
      <div className="w-full">
        <StateSurface
          size="page"
          icon="alert"
          title={t("Demo.states.expired.title")}
          explanation={t("Demo.states.expired.body")}
          note={t("Demo.states.expired.note")}
          className={surfaceClassName}
          actions={
            <form
              action="/demo/api/start"
              method="post"
              className="w-full md:w-auto"
            >
              <Button type="submit" className="h-11 w-full md:w-auto">
                {t("Demo.states.expired.start")}
              </Button>
            </form>
          }
        />
      </div>
    </LobbyShell>
  );
}
