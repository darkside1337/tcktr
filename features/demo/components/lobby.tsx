import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";

import { AccessLedger } from "@/components/showcase/access-ledger";
import { ProofItem } from "@/components/showcase/proof-item";
import { TourStop } from "@/components/showcase/tour-stop";
import { StateSurface } from "@/components/shared/state-surface";
import { TcktrLogo } from "@/components/shared/tcktr-logo";
import { Button, buttonVariants } from "@/components/ui/button";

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
        className="hidden h-7 w-auto dark:block md:h-[30px]"
      />
      <TcktrLogo
        arrangement="horizontal"
        treatment="primary"
        width={70}
        decorative
        className="block h-7 w-auto dark:hidden md:h-[30px]"
      />
    </>
  );
}

function LobbyHeader() {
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

  return (
    <header className="mx-auto flex w-[calc(100%-3rem)] max-w-[1280px] flex-none flex-col items-start gap-1 py-2 md:h-[72px] md:w-[calc(100%-10rem)] md:flex-row md:items-center md:justify-between md:gap-6 md:py-0">
      <Link
        href="/"
        aria-label={t("Demo.lobby.homeLabel")}
        dir="ltr"
        className="inline-flex min-h-11 items-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        <BrandLockup />
      </Link>
      <nav
        aria-label={t("Demo.lobby.navLabel")}
        className="flex flex-wrap items-center gap-x-4 gap-y-0 md:gap-6"
      >
        {links.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            className="inline-flex min-h-11 min-w-11 items-center rounded-md text-[13px] leading-5 font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus md:min-h-9 md:min-w-0"
          >
            {link.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}

function LobbyFooter() {
  const t = useTranslations();

  return (
    <footer className="mx-auto flex w-[calc(100%-3rem)] max-w-[1280px] flex-none flex-col items-start gap-3 border-t border-border py-4 pb-6 md:w-[calc(100%-10rem)] md:flex-row md:items-center md:justify-between md:gap-6 md:py-4 md:pb-6">
      <p className="m-0 text-[13px] leading-5 text-muted-foreground">
        {t("Demo.lobby.footer.tagline")}
      </p>
      <a
        href={SOURCE_HREF}
        className="inline-flex min-h-11 min-w-11 items-center gap-1 text-[13px] leading-5 font-medium text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus md:min-h-6 md:min-w-0"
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
}: {
  children: React.ReactNode;
  mainClassName?: string;
}) {
  const t = useTranslations();

  return (
    <div className="flex min-h-svh flex-col bg-background text-foreground">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:start-4 focus:z-50 focus:rounded-md focus:bg-card focus:px-4 focus:py-2 focus:text-sm focus:text-foreground focus:outline-2 focus:outline-offset-2 focus:outline-ring"
      >
        {t("Demo.lobby.skip")}
      </a>
      <LobbyHeader />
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

export function Lobby() {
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
      tail: "",
    },
  ];

  return (
    <LobbyShell>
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
            action="/api/demo/start"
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
            className="mt-6 grid w-full list-none gap-3 border-t border-border p-0 pt-4 md:mt-8 md:grid-cols-3 md:gap-4 md:ps-4"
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

export function LobbyUnavailable({ state }: { state: LobbyUnavailableState }) {
  const t = useTranslations();
  const surfaceClassName =
    "max-w-[560px] px-6 py-12 md:px-12 [&>p:first-of-type]:text-[19px] [&>p:first-of-type]:leading-[30px] [&>div]:mt-8 [&>p+p]:mt-6";

  if (state === "busy") {
    return (
      <LobbyShell mainClassName="items-center justify-center">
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
                href="/"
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
      <LobbyShell mainClassName="items-center justify-center">
        <div className="w-full">
          <StateSurface
            size="page"
            icon="alert"
            title={t("Demo.states.paused.title")}
            explanation={t("Demo.states.paused.body")}
            note={t("Demo.states.paused.note")}
            className={surfaceClassName}
            actions={
              <>
                <Link
                  href="/design-system"
                  className={buttonVariants({
                    variant: "secondary",
                    className: "h-11 border-control max-md:w-full",
                  })}
                >
                  {t("Demo.states.paused.designSystem")}
                </Link>
                <a
                  href={ARCHITECTURE_HREF}
                  className={buttonVariants({
                    variant: "secondary",
                    className: "h-11 border-control max-md:w-full",
                  })}
                >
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
    <LobbyShell mainClassName="items-center justify-center">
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
              action="/api/demo/start"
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
