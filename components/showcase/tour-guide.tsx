import type { ReactNode } from "react";
import { useTranslations } from "next-intl";

export type TourGuideStep = 1 | 2 | 3 | 4;

export type TourGuideProps = {
  /** Current step; fills the progress bars up to this step. */
  step?: TourGuideStep;
  /** Written step number, e.g. "Step 2 of 4". */
  stepLabel: string;
  /** Panel heading rendered as an h2. */
  title: string;
  /** One instruction sentence. */
  body: ReactNode;
  /** Quiet action beside the step label, e.g. Skip tour or Open ticket history. */
  aside?: ReactNode;
  /** Checklist or evidence list between the body and the action. */
  checklist?: ReactNode;
  /** Primary or secondary action at the end of the panel. */
  action?: ReactNode;
  /** Polite announcement text for in-place step changes. */
  status?: ReactNode;
  className?: string;
};

const BARS: readonly TourGuideStep[] = [1, 2, 3, 4];

export function TourGuide({
  step = 1,
  stepLabel,
  title,
  body,
  aside,
  checklist,
  action,
  status,
  className,
}: TourGuideProps) {
  const t = useTranslations();

  return (
    <section
      data-step={step}
      aria-labelledby="tk-tour-title"
      className={`flex w-full flex-col gap-1 rounded-xl border border-border bg-surface-container px-6 py-2 font-sans text-on-surface max-[720px]:px-4${className ? ` ${className}` : ""}`}
    >
      <div className="flex min-h-6 flex-wrap items-center justify-between gap-x-4 gap-y-1 max-[720px]:flex-col max-[720px]:items-start max-[720px]:gap-x-1 max-[720px]:gap-y-1">
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 max-[720px]:gap-x-1">
          <span aria-hidden="true" className="inline-flex items-center gap-1">
            {BARS.map((bar) => {
              const filled = bar <= step;
              return (
                <span
                  key={bar}
                  data-bar={bar}
                  data-filled={filled ? "true" : "false"}
                  className={`block h-1 w-6 rounded-full ${filled ? "bg-primary" : "bg-border"}`}
                />
              );
            })}
          </span>
          <p className="text-[13px] leading-5 font-medium whitespace-nowrap text-on-surface-variant">
            <span className="max-[720px]:sr-only">{t("Demo.tour.guided")}</span>
            <span aria-hidden="true" className="max-[720px]:sr-only">
              {" "}
              ·{" "}
            </span>
            <span>{stepLabel}</span>
          </p>
        </div>
        {aside ? (
          <div className="flex flex-none items-center max-[720px]:w-full">
            {aside}
          </div>
        ) : null}
      </div>

      <div className="flex items-end justify-between gap-6 max-[720px]:flex-col max-[720px]:items-start max-[720px]:gap-2">
        <div className="flex min-w-0 flex-col gap-1">
          <h2
            id="tk-tour-title"
            tabIndex={-1}
            className="text-base leading-6 font-semibold text-on-surface"
          >
            {title}
          </h2>
          <p className="text-base leading-6 text-on-surface-variant">{body}</p>
          {checklist ? <div className="mt-1">{checklist}</div> : null}
        </div>
        {action ? (
          <div className="flex flex-none items-center max-[720px]:w-full">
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
