import { clsx } from "cn";
import type { ReactNode } from "react";

import { guideSections } from "../../_shared/content";

/* ---------------------------------------------------------------------------
 * Page chrome
 * ------------------------------------------------------------------------- */

export function GuideNav() {
  return (
    <nav
      aria-label="Guide sections"
      className="atlas:sticky atlas:top-0 atlas:z-30 atlas:-mx-5 atlas:border-b atlas:border-silver atlas:bg-fog atlas:px-5 atlas:py-3 atlas:lg:top-8 atlas:lg:mx-0 atlas:lg:border-0 atlas:lg:bg-transparent atlas:lg:p-0"
    >
      <div className="atlas:hidden atlas:lg:block">
        <p className="atlas:text-heading-sm atlas:leading-heading-sm atlas:font-semibold atlas:text-ink">
          Atlas
          <span aria-hidden="true" className="atlas:text-cobalt">
            .
          </span>
        </p>
        <p className="atlas:mt-0.5 atlas:text-caption atlas:leading-caption atlas:text-smoke">
          Design direction · v1
        </p>
        <p className="atlas:mt-5 atlas:text-caption atlas:leading-caption atlas:font-medium atlas:text-ink">
          Contents
        </p>
      </div>
      <ul className="atlas:flex atlas:gap-1 atlas:overflow-x-auto atlas-scroll-thin atlas:lg:mt-2 atlas:lg:flex-col atlas:lg:gap-0.5 atlas:lg:overflow-visible">
        {guideSections.map((section, index) => (
          <li key={section.id} className="atlas:shrink-0 atlas:lg:shrink">
            <a
              href={`#${section.id}`}
              className="atlas-focus atlas:group atlas:flex atlas:items-center atlas:gap-2 atlas:rounded-pill atlas:px-3 atlas:py-1.5 atlas:text-caption atlas:leading-caption atlas:text-graphite atlas:transition-colors atlas:duration-150 atlas:hover:bg-mist atlas:hover:text-ink atlas:lg:rounded-inline atlas:lg:px-2"
            >
              <span
                aria-hidden="true"
                className="atlas:hidden atlas:h-4 atlas:w-0.5 atlas:rounded-pill atlas:bg-transparent atlas:transition-colors atlas:group-hover:bg-cobalt atlas:group-focus-visible:bg-cobalt atlas:lg:block"
              />
              <span className="atlas:text-smoke atlas:tabular-nums">
                {String(index + 1).padStart(2, "0")}
              </span>
              <span>{section.title}</span>
            </a>
          </li>
        ))}
      </ul>
      <p className="atlas:hidden atlas:pt-5 atlas:text-caption atlas:leading-caption atlas:text-smoke atlas:lg:block">
        Sen · four surfaces
        <br />
        two accents · no shadows
      </p>
    </nav>
  );
}

export function Section({
  id,
  number,
  title,
  intro,
  children,
}: {
  id: string;
  number: string;
  title: string;
  intro?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="atlas:scroll-mt-20 atlas:border-t atlas:border-silver atlas:pt-10 atlas:lg:scroll-mt-8 atlas:lg:pt-14"
    >
      <div className="atlas:flex atlas:items-baseline atlas:gap-3">
        <span className="atlas:text-caption atlas:leading-caption atlas:tabular-nums atlas:text-smoke">
          {number}
        </span>
        <h2
          id={`${id}-title`}
          className="atlas:text-heading atlas:leading-heading atlas:font-semibold atlas:text-ink"
        >
          {title}
        </h2>
      </div>
      {intro ? (
        <p className="atlas:mt-3 atlas:max-w-[66ch] atlas:text-body atlas:leading-body atlas:text-graphite">
          {intro}
        </p>
      ) : null}
      <div className="atlas:mt-6">{children}</div>
    </section>
  );
}

export function Subhead({
  children,
  note,
}: {
  children: ReactNode;
  note?: ReactNode;
}) {
  return (
    <div className="atlas:mb-3 atlas:flex atlas:flex-wrap atlas:items-baseline atlas:justify-between atlas:gap-x-4 atlas:gap-y-1">
      <h3 className="atlas:text-heading-sm atlas:leading-heading-sm atlas:font-semibold atlas:text-ink">
        {children}
      </h3>
      {note ? (
        <p className="atlas:text-caption atlas:leading-caption atlas:text-smoke">
          {note}
        </p>
      ) : null}
    </div>
  );
}

export function Panel({
  children,
  tone = "snow",
  className,
}: {
  children: ReactNode;
  tone?: "snow" | "fog" | "mist";
  className?: string;
}) {
  return (
    <div
      className={clsx(
        "atlas:rounded-surface atlas:border atlas:border-silver",
        tone === "snow" && "atlas:bg-snow",
        tone === "fog" && "atlas:bg-fog",
        tone === "mist" && "atlas:bg-mist",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function Specimen({
  label,
  note,
  children,
  className,
}: {
  label: string;
  note?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <figure className={clsx("atlas:min-w-0", className)}>
      <figcaption className="atlas:mb-2 atlas:text-caption atlas:leading-caption atlas:font-medium atlas:text-smoke">
        {label}
      </figcaption>
      <div className="atlas:rounded-surface atlas:border atlas:border-silver atlas:bg-snow atlas:p-4">
        {children}
      </div>
      {note ? (
        <p className="atlas:mt-2 atlas:text-caption atlas:leading-caption atlas:text-smoke">
          {note}
        </p>
      ) : null}
    </figure>
  );
}

export function Prose({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={clsx(
        "atlas:max-w-[68ch] atlas:text-body atlas:leading-body atlas:text-graphite",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function Code({ children }: { children: ReactNode }) {
  return (
    <code className="atlas:rounded-inline atlas:bg-mist atlas:px-1.5 atlas:py-0.5 atlas:font-mono atlas:text-caption atlas:text-ink">
      {children}
    </code>
  );
}

/* ---------------------------------------------------------------------------
 * Tables
 * ------------------------------------------------------------------------- */

export function TableShell({
  caption,
  children,
  className,
}: {
  caption: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={clsx(
        "atlas-scroll-thin atlas:overflow-x-auto atlas:rounded-surface atlas:border atlas:border-silver atlas:bg-snow atlas:@container",
        className,
      )}
    >
      <table className="atlas:w-full atlas:border-collapse atlas:text-left atlas:text-caption atlas:leading-caption atlas:[&>tbody>tr:last-child>td]:border-b-0">
        <caption className="atlas:sr-only">{caption}</caption>
        {children}
      </table>
    </div>
  );
}

export function Th({
  children,
  className,
  scope = "col",
}: {
  children: ReactNode;
  className?: string;
  scope?: "col" | "row";
}) {
  return (
    <th
      scope={scope}
      className={clsx(
        "atlas:border-b atlas:border-silver atlas:bg-mist atlas:px-4 atlas:py-3 atlas:align-bottom atlas:font-medium atlas:text-graphite",
        className,
      )}
    >
      {children}
    </th>
  );
}

export function Td({
  children,
  className,
  mono = false,
  dense = false,
}: {
  children: ReactNode;
  className?: string;
  mono?: boolean;
  dense?: boolean;
}) {
  return (
    <td
      className={clsx(
        "atlas:border-b atlas:border-silver atlas:px-4",
        dense ? "atlas:py-2.5 atlas:sm:py-1.5" : "atlas:py-3",
        mono && "atlas:font-mono atlas:text-[13px]",
        className,
      )}
    >
      {children}
    </td>
  );
}

/* ---------------------------------------------------------------------------
 * Colour swatches. Static class names only; no inline colour styles.
 * ------------------------------------------------------------------------- */

export const swatchClass: Record<string, string> = {
  snow: "atlas:bg-snow atlas:border atlas:border-silver",
  fog: "atlas:bg-fog atlas:border atlas:border-silver",
  mist: "atlas:bg-mist atlas:border atlas:border-silver",
  silver: "atlas:bg-silver",
  line: "atlas:bg-line",
  ink: "atlas:bg-ink",
  charcoal: "atlas:bg-charcoal",
  graphite: "atlas:bg-graphite",
  smoke: "atlas:bg-smoke",
  ash: "atlas:bg-ash",
  emerald: "atlas:bg-emerald",
  cobalt: "atlas:bg-cobalt",
  coral: "atlas:bg-coral",
};

export function Swatch({
  token,
  size = "md",
}: {
  token: keyof typeof swatchClass;
  size?: "sm" | "md";
}) {
  return (
    <span
      aria-hidden="true"
      className={clsx(
        "atlas:inline-block atlas:shrink-0 atlas:rounded-inline",
        size === "sm" ? "atlas:size-3" : "atlas:size-4",
        swatchClass[token],
      )}
    />
  );
}
