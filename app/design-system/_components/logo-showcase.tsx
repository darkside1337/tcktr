import { ArrowUpRight } from "lucide-react";
import { clsx } from "cn";
import type { ReactNode } from "react";

import { TcktrLogo } from "@/components/shared/tcktr-logo";

const ARRANGEMENTS = [
  {
    name: "Symbol",
    detail: "The bubble and ticket on their own, for icons and tight spaces.",
    arrangement: "symbol",
    width: 64,
  },
  {
    name: "Wordmark",
    detail: "Outlined Inter at 750. Names the product without the mark.",
    arrangement: "wordmark",
    width: 180,
  },
  {
    name: "Stacked",
    detail: "Centred mark over the wordmark, for tall or narrow placements.",
    arrangement: "stacked",
    width: 104,
  },
  {
    name: "Monogram",
    detail: "A compact T. An exploratory companion, never a replacement.",
    arrangement: "monogram",
    width: 56,
  },
] as const;

const SURFACES = [
  {
    name: "Atlas dark",
    detail: "Reverse lockup on the default #101010 canvas.",
    treatment: "reverse",
    plate: "border-[#262626] bg-[#101010]",
  },
  {
    name: "Atlas light",
    detail: "Primary lockup on the #f7f7f7 reading.",
    treatment: "primary",
    plate: "border-[#dcdcdc] bg-[#f7f7f7]",
  },
  {
    name: "Reverse",
    detail: "Lagoon mark and white wordmark on brand navy #0B1B35.",
    treatment: "reverse",
    plate: "border-[#1e2d4a] bg-[#0B1B35]",
  },
  {
    name: "Monochrome",
    detail: "One-colour navy for single-ink and low-fidelity output.",
    treatment: "mono",
    plate: "border-[#dcdcdc] bg-[#f7f7f7]",
  },
] as const;

const SIZES = [16, 24, 32, 48, 64, 96, 128] as const;

const DOWNLOADS = [
  ["Primary horizontal", "tcktr-primary-horizontal.svg"],
  ["Symbol", "tcktr-symbol.svg"],
  ["Stacked", "tcktr-stacked.svg"],
  ["Wordmark", "tcktr-wordmark.svg"],
  ["Monogram", "tcktr-monogram.svg"],
  ["Monochrome", "tcktr-monochrome.svg"],
  ["Reverse", "tcktr-reverse.svg"],
] as const;

function Subhead({ children, note }: { children: ReactNode; note?: string }) {
  return (
    <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h3 className="text-base leading-[1.5] font-semibold text-foreground">
        {children}
      </h3>
      {note ? (
        <p className="text-[13px] leading-5 text-muted-foreground">{note}</p>
      ) : null}
    </div>
  );
}

export function LogoShowcase() {
  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h3 className="text-[22px] leading-[30px] font-semibold text-foreground">
          One mark. One conversation.
        </h3>
        <p className="max-w-[42ch] text-[13px] leading-5 text-muted-foreground">
          A speech bubble holding a ticket: a conversation that becomes a
          record. One family covers every placement, from a 16 px favicon to a
          full-width lockup.
        </p>
      </div>

      <div className="mt-6 overflow-hidden rounded-xl border border-[#262626] bg-[#101010]">
        <div className="flex flex-col gap-8 px-6 py-10 sm:px-10 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-[13px] leading-5 font-medium text-[#b0b0b0]">
              Primary horizontal lockup
            </p>
            <TcktrLogo
              arrangement="horizontal"
              treatment="reverse"
              width={420}
              decorative
              className="mt-4 h-auto max-w-full"
            />
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-3">
            {[
              { name: "Lagoon", value: "#08BFA5", dot: "bg-[#08BFA5]" },
              {
                name: "Navy",
                value: "#0B1B35",
                dot: "bg-[#0B1B35] ring-1 ring-[#3a3a3a]",
              },
              { name: "White", value: "#FFFFFF", dot: "bg-[#FFFFFF]" },
            ].map((colour) => (
              <div key={colour.name}>
                <div
                  className={clsx("size-5 rounded-full", colour.dot)}
                  aria-hidden="true"
                />
                <p className="mt-2 text-[13px] leading-5 font-medium text-[#f5f5f5]">
                  {colour.name}
                </p>
                <p className="text-[13px] leading-5 tabular-nums text-[#b0b0b0]">
                  {colour.value}
                </p>
              </div>
            ))}
          </div>
        </div>
        <p className="border-t border-[#262626] px-6 py-3 text-[13px] leading-5 text-[#b0b0b0] sm:px-10">
          Shown reversed so the lockup holds its contrast on the dark canvas.
        </p>
      </div>

      <div className="mt-10">
        <Subhead note="One family, four arrangements">Arrangements</Subhead>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {ARRANGEMENTS.map((item) => (
            <figure
              key={item.arrangement}
              className="overflow-hidden rounded-xl border border-border bg-card"
            >
              <div className="flex h-44 items-center justify-center border-b border-[#dcdcdc] bg-[#f7f7f7] px-6">
                <TcktrLogo
                  arrangement={item.arrangement}
                  width={item.width}
                  decorative
                  className="h-auto max-w-full"
                />
              </div>
              <figcaption className="px-4 py-3">
                <p className="text-[13px] leading-5 font-medium text-foreground">
                  {item.name}
                </p>
                <p className="mt-0.5 text-[13px] leading-5 text-muted-foreground">
                  {item.detail}
                </p>
              </figcaption>
            </figure>
          ))}
        </div>
      </div>

      <div className="mt-10">
        <Subhead note="Colour stays in the artwork; the canvas stays neutral">
          Surfaces
        </Subhead>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {SURFACES.map((surface) => (
            <figure
              key={surface.name}
              className="overflow-hidden rounded-xl border border-border bg-card"
            >
              <div
                className={clsx(
                  "flex h-36 items-center justify-center border-b px-6",
                  surface.plate,
                )}
              >
                <TcktrLogo
                  arrangement="horizontal"
                  treatment={surface.treatment}
                  width={200}
                  decorative
                  className="h-auto max-w-full"
                />
              </div>
              <figcaption className="px-4 py-3">
                <p className="text-[13px] leading-5 font-medium text-foreground">
                  {surface.name}
                </p>
                <p className="mt-0.5 text-[13px] leading-5 text-muted-foreground">
                  {surface.detail}
                </p>
              </figcaption>
            </figure>
          ))}
        </div>
      </div>

      <div className="mt-10">
        <Subhead note="Rendered at actual pixel sizes">Scale</Subhead>
        <div
          role="group"
          aria-label="Symbol at actual pixel sizes"
          className="flex flex-wrap items-end gap-x-8 gap-y-6 rounded-xl border border-[#dcdcdc] bg-[#f7f7f7] p-4 sm:p-6"
        >
          {SIZES.map((size) => (
            <figure
              key={size}
              className="flex shrink-0 flex-col items-center gap-2"
            >
              <div className="flex h-[128px] items-end">
                <TcktrLogo arrangement="symbol" width={size} decorative />
              </div>
              <figcaption className="text-[11px] leading-4 tabular-nums text-[#5c5c5c]">
                {size} px
              </figcaption>
            </figure>
          ))}
        </div>
      </div>

      <div className="mt-10">
        <Subhead note="Proposed for review, not yet normative">
          Clearspace and minimum size
        </Subhead>
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
          <div className="flex flex-col justify-between gap-6 rounded-xl border border-border bg-card p-5 sm:p-6">
            <div className="flex items-center justify-center rounded-lg border border-dashed border-[#08BFA5]/60 bg-[#f7f7f7] p-8">
              <div className="rounded-sm border border-dashed border-[#08BFA5] p-3">
                <TcktrLogo arrangement="symbol" width={64} decorative />
              </div>
            </div>
            <p className="text-[13px] leading-5 text-muted-foreground">
              <span className="font-medium text-foreground">x</span> is 25% of
              the symbol height. Keep that margin on every side; the horizontal
              lockup uses the wordmark cap height instead.
            </p>
          </div>

          <div className="rounded-xl border border-border bg-card p-5 sm:p-6">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-[13px] leading-5 font-medium text-foreground">
                Guidance
              </h4>
              <span className="rounded-full border border-border px-2 py-0.5 text-[11px] leading-4 text-muted-foreground">
                Proposed
              </span>
            </div>
            <dl className="mt-4 space-y-4">
              <div>
                <dt className="text-[13px] leading-5 font-medium text-foreground">
                  Minimum size
                </dt>
                <dd className="mt-0.5 text-[13px] leading-5 text-muted-foreground">
                  Symbol and monogram 16 px; wordmark and stacked lockup 80 px
                  wide; horizontal lockup 120 px wide.
                </dd>
              </div>
              <div>
                <dt className="text-[13px] leading-5 font-medium text-foreground">
                  Clearspace
                </dt>
                <dd className="mt-0.5 text-[13px] leading-5 text-muted-foreground">
                  Keep 25% of the symbol height clear on every side. Do not
                  place type, controls or a container edge inside that margin.
                </dd>
              </div>
              <div>
                <dt className="flex items-center gap-2 text-[13px] leading-5 font-medium text-foreground">
                  <span
                    className="size-3 rounded-sm bg-[#08BFA5]"
                    aria-hidden="true"
                  />
                  Lagoon is asset-only
                </dt>
                <dd className="mt-0.5 text-[13px] leading-5 text-muted-foreground">
                  #08BFA5 never carries UI text. It measures 2.33:1 on white,
                  below the 4.5:1 text minimum, so it is reserved for logo
                  fills, marks and other non-text artwork.
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </div>

      <div className="mt-10">
        <Subhead note="Seven files, vector SVG">Download</Subhead>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {DOWNLOADS.map(([label, file]) => (
            <a
              key={file}
              href={`/brand/tcktr/${file}`}
              download
              className="group flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-3 transition-colors duration-150 hover:border-control hover:bg-muted focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <span>
                <span className="block text-[13px] leading-5 font-medium text-foreground">
                  {label}
                </span>
                <span className="block text-[13px] leading-5 text-muted-foreground">
                  SVG · {file}
                </span>
              </span>
              <ArrowUpRight
                aria-hidden="true"
                className="size-4 shrink-0 text-muted-foreground transition-colors duration-150 group-hover:text-foreground"
              />
            </a>
          ))}
        </div>
        <p className="mt-3 text-[13px] leading-5 text-muted-foreground">
          Every downloadable file uses the outlined wordmark and the same mark
          geometry as the React lockups above.
        </p>
      </div>
    </div>
  );
}
