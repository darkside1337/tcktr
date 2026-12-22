import type { Metadata } from "next";
import { DirectionProvider } from "@base-ui/react/direction-provider";
import { cn } from "cn";
import { Link2 } from "lucide-react";

import { TcktrLogo } from "@/components/shared/tcktr-logo";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";

import { PRIORITIES, STATUSES, tickets } from "./_data/content";
import { SECTIONS, SECTION_META } from "./_data/sections";
import { LogoShowcase } from "./_components/logo-showcase";
import { NewPrimitives } from "./_components/new-primitives";
import { Screens } from "./_components/screens";
import { SectionNav } from "./_components/section-nav";
import { ThemeToggle } from "./_components/theme-toggle";
import { CAP, FOCUS_RING } from "./_components/vocabulary";
import { Accessibility } from "./_components/page/accessibility";
import { Colors } from "./_components/page/colors";
import { Controls } from "./_components/page/controls";
import { Deprecated } from "./_components/page/deprecated";
import { DoDont } from "./_components/page/do-dont";
import { Foundations } from "./_components/page/foundations";
import { Iconography } from "./_components/page/iconography";
import { Motion } from "./_components/page/motion";
import { Section } from "./_components/page/shared";
import { StateMatrix } from "./_components/page/states";
import { TokenReference } from "./_components/page/tokens";
import { Typography } from "./_components/page/typography";
import { Usage } from "./_components/page/usage";
import { ProductVocabulary } from "./_components/page/product";

export const metadata: Metadata = {
  title: "Tcktr design system — Atlas",
  description:
    "The internal reference for Atlas: Slate by default, Slate Light with the light class, and the product primitives, states, vocabulary and composition used by Tcktr.",
};

export default function DesignPage() {
  const identity = SECTION_META.identity;

  return (
    <DirectionProvider direction="ltr">
      <div
        dir="ltr"
        lang="en"
        data-design-system-island="en"
        className="min-h-screen bg-background text-foreground"
      >
        <a
          href="#design-content"
          className={cn(
            "sr-only rounded-md border border-border bg-card px-3 py-2 text-[13px] leading-5 font-medium text-foreground focus:not-sr-only focus:fixed focus:top-3 focus:start-3 focus:z-50",
            FOCUS_RING,
          )}
        >
          Skip to content
        </a>

        <header className="sticky top-0 z-50 border-b border-border bg-background">
          <div className="mx-auto flex w-full max-w-[1200px] flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 sm:px-6 lg:px-8">
            <a
              href="#identity"
              className={cn(
                "flex shrink-0 items-center gap-2.5 rounded-md",
                FOCUS_RING,
              )}
            >
              <span className="[.light_&]:hidden">
                <TcktrLogo
                  arrangement="horizontal"
                  treatment="reverse"
                  width={120}
                  label="Tcktr horizontal logo"
                />
              </span>
              <span className="hidden [.light_&]:block">
                <TcktrLogo
                  arrangement="horizontal"
                  treatment="primary"
                  width={120}
                  label="Tcktr horizontal logo"
                />
              </span>
              <span className="text-[13px] leading-5 whitespace-nowrap text-muted-foreground">
                Design system
              </span>
            </a>
            <SectionNav
              sections={SECTIONS.map(({ id, label }) => ({ id, label }))}
            />
            <div className="ms-auto flex shrink-0 items-center gap-2">
              <ThemeToggle />
              <Badge variant="secondary">Atlas</Badge>
            </div>
          </div>
        </header>

        <main
          id="design-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-[1200px] px-4 pb-16 sm:px-6 lg:px-8"
        >
          <section
            id="identity"
            tabIndex={-1}
            aria-labelledby="identity-title"
            className="scroll-mt-32 pt-12 pb-14 sm:pt-16"
          >
            <p className={cn(CAP, "font-medium tabular-nums")}>
              {identity.number} · Last reviewed {identity.reviewed} · Atlas
            </p>
            <div className="group mt-3 flex items-baseline gap-3">
              <h1
                id="identity-title"
                className="max-w-[22ch] text-[34px] leading-[44px] font-semibold text-foreground"
              >
                One queue. One conversation. One calm surface.
              </h1>
              <a
                href="#identity"
                aria-label="Link to Identity"
                className={cn(
                  "rounded-md opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100",
                  FOCUS_RING,
                )}
              >
                <Link2
                  aria-hidden="true"
                  className="size-3.5 text-muted-foreground"
                />
              </a>
            </div>
            <p className="mt-4 max-w-[70ch] text-base leading-[1.65] text-muted-foreground">
              Slate is the default reading; Slate Light is one class away. This
              is the single reference for Atlas: tokens, primitives, states and
              the rules that hold them together.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-2">
              <a
                href="#controls"
                className={buttonVariants({ variant: "default", size: "sm" })}
              >
                Meet the components
              </a>
              <a
                href="#logo"
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                Logo and identity
              </a>
            </div>
          </section>

          <div className="space-y-14">
            <Section
              id="logo"
              title="Logo"
              description="The horizontal lockup is the default, with the symbol and wordmark sharing one baseline. Clear space, minimum size and the reverse treatment follow."
            >
              <LogoShowcase />
            </Section>

            <Colors />
            <Typography />
            <Foundations />
            <Controls />
            <StateMatrix />
            <Section
              id="extended"
              title="Extended primitives"
              description="The second layer of the component kit: tables, overlays, menus, tabs, selection, identity, pagination, segments and scrolling. These are the shipped product primitives, not specimens."
            >
              <NewPrimitives />
            </Section>
            <ProductVocabulary />
            <Section
              id="screens"
              title="Screens"
              description="The product vocabulary assembled into real screens: queue, conversation and settings at app scale, built only from the primitives above."
            >
              <Screens />
            </Section>
            <Accessibility />
            <DoDont />
            <TokenReference />
            <Iconography />
            <Motion />
            <Usage />
            <Deprecated />

            <footer className="flex flex-wrap items-baseline justify-between gap-2 border-t border-border pt-6">
              <p className="text-[13px] leading-5 text-muted-foreground">
                Atlas · Northwind Supply · {tickets.length} fixture tickets ·{" "}
                {STATUSES.length} statuses · {PRIORITIES.length} priorities
              </p>
              <p className="text-[13px] leading-5 text-muted-foreground">
                Slate default · Slate Light with class=&quot;light&quot; · no
                shadows · no letter-spacing
              </p>
            </footer>
          </div>
        </main>
      </div>
    </DirectionProvider>
  );
}
