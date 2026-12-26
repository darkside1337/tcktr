import type { ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ArrowRight } from "lucide-react";

import { RevealFact } from "@/components/showcase/reveal-fact";
import { LtrIsolateTicketKeys } from "@/lib/i18n/bidi";
import { isRtlLocale } from "@/lib/i18n/locale";

export type RevealFactItem = {
  readonly label: string;
  readonly value: string;
};

export type RevealCardProps = {
  /** Reveal heading; defaults to the approved hidden-note title. */
  title?: string;
  /** Explanation sentence; defaults to the approved hidden-note body. */
  body?: ReactNode;
  /** Fact grid items; defaults to the three approved facts in order. */
  facts?: readonly RevealFactItem[];
  /** Quiet action beside the primary action, e.g. Skip tour. */
  aside?: ReactNode;
  /** Action shown after the proof links, e.g. Continue as Priya. */
  action?: ReactNode;
  /** Polite announcement text for in-place step changes. */
  status?: ReactNode;
  className?: string;
};

const PROOF_TEST_HREF =
  "https://github.com/darkside1337/tcktr/blob/eacc10c/features/conversations/tests/queries.integration.test.ts";
const PROOF_ADR_HREF =
  "https://github.com/darkside1337/tcktr/blob/eacc10c/docs/adr/0006-derived-record-visibility.md";
const PROOF_LINK_CLASS =
  "inline-flex min-h-6 items-center gap-1 rounded-md text-[13px] leading-5 font-medium text-on-surface underline decoration-border underline-offset-4 hover:decoration-on-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus pointer-coarse:min-h-11 max-[900px]:min-h-11";

export function RevealCard({
  title,
  body,
  facts,
  aside,
  action,
  status,
  className,
}: RevealCardProps) {
  const t = useTranslations();
  const locale = useLocale();
  const rtl = isRtlLocale(locale);
  const resolvedTitle = title ?? t("Demo.reveal.title");
  const resolvedBody = body ?? t("Demo.reveal.body");
  const resolvedFacts = facts ?? [
    {
      label: t("Demo.reveal.facts.visible.label"),
      value: t("Demo.reveal.facts.visible.value"),
    },
    {
      label: t("Demo.reveal.facts.filtered.label"),
      value: t("Demo.reveal.facts.filtered.value"),
    },
    {
      label: t("Demo.reveal.facts.notSelected.label"),
      value: t("Demo.reveal.facts.notSelected.value"),
    },
  ];

  return (
    <section
      aria-labelledby="tk-reveal-title"
      className={`flex w-full flex-col gap-4 rounded-xl border border-border bg-surface-container p-6 font-sans text-on-surface max-[720px]:gap-2 max-[720px]:p-4${className ? ` ${className}` : ""}`}
    >
      <p className="text-[13px] leading-5 font-medium text-on-surface-variant">
        {t("Demo.reveal.kicker")}
      </p>
      <h2
        id="tk-reveal-title"
        tabIndex={-1}
        className="max-w-[24ch] text-[22px] leading-[30px] font-semibold"
      >
        {resolvedTitle}
      </h2>
      <p className="max-w-[68ch] text-base leading-[1.65] text-on-surface">
        {typeof resolvedBody === "string" ? (
          <LtrIsolateTicketKeys text={resolvedBody} rtl={rtl} />
        ) : (
          resolvedBody
        )}
      </p>

      <div className="grid grid-cols-3 gap-4 border-t border-border pt-4 max-[720px]:grid-cols-1 max-[720px]:gap-2">
        {resolvedFacts.map((fact) => (
          <RevealFact key={fact.label} label={fact.label} value={fact.value} />
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-6 max-[720px]:flex-col max-[720px]:items-stretch max-[720px]:gap-3">
        <div className="flex flex-wrap items-center gap-6">
          {[
            { href: PROOF_TEST_HREF, label: t("Demo.reveal.links.test") },
            { href: PROOF_ADR_HREF, label: t("Demo.reveal.links.adr") },
          ].map((link) => (
            <a key={link.href} href={link.href} className={PROOF_LINK_CLASS}>
              {link.label}
              <ArrowRight
                aria-hidden="true"
                className="size-3.5 rtl:rotate-180"
              />
            </a>
          ))}
        </div>
        {aside || action ? (
          <div className="ms-auto flex flex-none flex-wrap items-center justify-end gap-3 max-[720px]:ms-0 max-[720px]:w-full max-[720px]:flex-col max-[720px]:items-stretch max-[720px]:*:w-full">
            {aside}
            {action}
          </div>
        ) : null}
      </div>
      {status ? (
        <p
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className="sr-only"
        >
          {status}
        </p>
      ) : null}
    </section>
  );
}
