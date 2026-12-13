import { AlertGlyph } from "./inline-notice";

export type FormErrorSummaryLink = {
  href: string;
  label: string;
  onClick?: React.MouseEventHandler<HTMLAnchorElement>;
};

type FormErrorSummaryProps = {
  id?: string;
  notice: string;
  links?: FormErrorSummaryLink[];
  ref?: React.Ref<HTMLDivElement>;
};

// The admin and composer validation pattern: one summary above the fields,
// announcing itself, that links each failing field. The frame keeps it on the
// surface with a full-strength error border rather than tinting the fill.
export function FormErrorSummary({
  id,
  notice,
  links = [],
  ref,
}: FormErrorSummaryProps) {
  return (
    <div
      id={id}
      ref={ref}
      role="alert"
      tabIndex={-1}
      data-error-summary
      className="flex items-start gap-3 rounded-xl border border-error bg-surface-container p-4 text-foreground outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <AlertGlyph className="mt-0.5 size-5 shrink-0 text-error" />
      <div className="flex min-w-0 flex-col gap-2">
        <p className="text-base leading-6 font-medium">{notice}</p>
        {links.length > 0 ? (
          <ul className="flex flex-wrap gap-x-6 gap-y-1 text-[13px] leading-5 text-error">
            {links.map((link) => (
              <li key={`${link.href}-${link.label}`}>
                <a
                  href={link.href}
                  onClick={link.onClick}
                  className="underline underline-offset-2 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}
