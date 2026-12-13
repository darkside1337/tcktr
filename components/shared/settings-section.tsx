import { cn } from "cn";

type SettingsSectionProps = {
  title: string;
  description?: string;
  children: React.ReactNode;
  // Save and Discard live in the footer slot; a read-only section omits it.
  footer?: React.ReactNode;
  className?: string;
};

// The 720px settings block: an h2, an optional supporting sentence, the fields
// and an optional action foot above a hairline. It owns no domain data, so the
// page decides its width and the feature supplies the fields and actions.
export function SettingsSection({
  title,
  description,
  children,
  footer,
  className,
}: SettingsSectionProps) {
  return (
    <section
      data-settings-section
      className={cn(
        "flex w-full flex-col rounded-xl border border-border bg-card p-4 md:p-6",
        className,
      )}
    >
      <div className="flex flex-col gap-1">
        <h2 className="text-[22px] leading-[30px] font-semibold text-foreground">
          {title}
        </h2>
        {description ? (
          <p className="text-base leading-[1.65] text-muted-foreground">
            {description}
          </p>
        ) : null}
      </div>
      <div
        className={cn(
          "mt-4 flex flex-col gap-4",
          // A section with no description sits 28px under its heading; with a
          // description the heading-to-description gap is 4 and the body keeps
          // its 24px rhythm.
          description ? "md:mt-6" : "md:mt-7",
        )}
      >
        {children}
      </div>
      {footer ? (
        <div
          data-settings-footer
          className="mt-4 flex flex-col-reverse gap-2 border-t border-border pt-4 md:mt-6 md:flex-row md:items-center md:justify-end max-md:sticky max-md:bottom-0 max-md:z-10 max-md:bg-card"
        >
          {footer}
        </div>
      ) : null}
    </section>
  );
}
