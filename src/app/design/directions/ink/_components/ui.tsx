import { clsx } from "cn";
import { Check, ChevronDown, CircleAlert, LoaderCircle, X } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

/* ---------------------------------- Button --------------------------------- */

export type ButtonVariant = "primary" | "outline" | "ghost" | "danger" | "link";

export type ButtonSize = "xs" | "sm" | "lg";

const buttonBase =
  "ink:inline-flex ink:shrink-0 ink:items-center ink:justify-center ink:gap-1.5 ink:rounded-control ink:border ink:font-medium ink:leading-5 ink:whitespace-nowrap ink-transition ink:active:translate-y-px ink:disabled:cursor-not-allowed ink:disabled:border-line-soft ink:disabled:bg-paper ink:disabled:text-faint ink:disabled:active:translate-y-0";

const buttonSizes: Record<ButtonSize, string> = {
  xs: "ink:h-7 ink:px-2 ink:text-[0.75rem]",
  sm: "ink:h-8 ink:px-3 ink:text-[0.875rem]",
  lg: "ink:h-10 ink:px-4 ink:text-[0.875rem]",
};

const buttonVariants: Record<ButtonVariant, string> = {
  primary:
    "ink:border-ink ink:bg-ink ink:text-paper ink:hover:border-ink-hover ink:hover:bg-ink-hover ink:active:border-ink-active ink:active:bg-ink-active",
  outline:
    "ink:border-control ink:bg-paper ink:text-ink ink:hover:border-ink ink:active:bg-wash",
  ghost:
    "ink:border-transparent ink:bg-transparent ink:text-ink-2 ink:hover:bg-wash ink:hover:text-ink ink:active:bg-wash",
  danger:
    "ink:border-2 ink:border-ink ink:bg-paper ink:font-semibold ink:text-ink ink:hover:bg-wash ink:active:bg-wash",
  link: "ink:border-transparent ink:bg-transparent ink:p-0 ink:text-ink ink:underline ink:decoration-control ink:underline-offset-4 ink:hover:decoration-ink",
};

const iconSizes: Record<ButtonSize, string> = {
  xs: "ink:size-7",
  sm: "ink:size-8",
  lg: "ink:size-10",
};

const linkSizes: Record<ButtonSize, string> = {
  xs: "ink:text-[0.75rem]",
  sm: "ink:text-[0.875rem]",
  lg: "ink:text-[1rem]",
};

export function buttonClass({
  variant = "primary",
  size = "sm",
  icon = false,
  className,
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: boolean;
  className?: string;
} = {}) {
  return clsx(
    buttonBase,
    icon
      ? clsx("ink:p-0", iconSizes[size])
      : variant === "link"
        ? linkSizes[size]
        : buttonSizes[size],
    buttonVariants[variant],
    className,
  );
}

export function Button({
  variant = "primary",
  size = "sm",
  className,
  ...props
}: ComponentProps<"button"> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
}) {
  return (
    <button
      type="button"
      className={buttonClass({ variant, size, className })}
      {...props}
    />
  );
}

export function IconButton({
  label,
  size = "sm",
  variant = "outline",
  className,
  children,
  ...props
}: ComponentProps<"button"> & {
  label: string;
  size?: ButtonSize;
  variant?: ButtonVariant;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      className={buttonClass({ variant, size, icon: true, className })}
      {...props}
    >
      {children}
    </button>
  );
}

/* ---------------------------------- Inputs --------------------------------- */

const fieldBase =
  "ink:rounded-control ink:border ink:border-control ink:bg-paper ink:text-ink ink:text-body ink:placeholder:text-muted ink-transition ink:hover:border-ink ink:disabled:cursor-not-allowed ink:disabled:border-line-soft ink:disabled:text-faint";

export function Input({
  className,
  invalid,
  leadingIcon,
  ...props
}: ComponentProps<"input"> & { invalid?: boolean; leadingIcon?: ReactNode }) {
  const input = (
    <input
      className={clsx(
        fieldBase,
        "ink:h-8 ink:w-full ink:text-body",
        leadingIcon ? "ink:pr-2.5 ink:pl-8" : "ink:px-2.5",
        invalid && "ink:border-2 ink:border-ink",
        className,
      )}
      {...props}
    />
  );

  if (!leadingIcon) return input;

  return (
    <span className="ink:relative ink:block">
      <span className="ink:pointer-events-none ink:absolute ink:top-1/2 ink:left-2.5 ink:flex ink:-translate-y-1/2 ink:items-center ink:text-muted">
        {leadingIcon}
      </span>
      {input}
    </span>
  );
}

export function Textarea({
  className,
  invalid,
  ...props
}: ComponentProps<"textarea"> & { invalid?: boolean }) {
  return (
    <textarea
      className={clsx(
        fieldBase,
        "ink:min-h-24 ink:w-full ink:resize-y ink:p-2.5",
        invalid && "ink:border-2 ink:border-ink",
        className,
      )}
      {...props}
    />
  );
}

export function Select({
  options,
  className,
  ...props
}: ComponentProps<"select"> & {
  options: ReadonlyArray<{ value: string; label: string }>;
}) {
  return (
    <span className={clsx("ink:relative ink:block", className)}>
      <select
        className={clsx(
          fieldBase,
          "ink:h-8 ink:w-full ink:appearance-none ink:pr-8 ink:pl-2.5",
        )}
        {...props}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <ChevronDown
        aria-hidden="true"
        className="ink:pointer-events-none ink:absolute ink:top-1/2 ink:right-2 ink:size-3.5 ink:-translate-y-1/2 ink:text-muted"
      />
    </span>
  );
}

export function Checkbox({
  label,
  className,
  ...props
}: Omit<ComponentProps<"input">, "type"> & { label: ReactNode }) {
  return (
    <label
      className={clsx(
        "ink:inline-flex ink:items-center ink:gap-2 ink:text-body ink:text-ink",
        props.disabled && "ink:cursor-not-allowed ink:text-faint",
        className,
      )}
    >
      <span className="ink:relative ink:inline-flex ink:size-4 ink:shrink-0">
        <input type="checkbox" className="ink-checkbox" {...props} />
        <Check
          aria-hidden="true"
          className="ink-checkmark ink:pointer-events-none ink:absolute ink:inset-0 ink:m-auto ink:size-3 ink:text-paper ink:opacity-0"
        />
      </span>
      <span>{label}</span>
    </label>
  );
}

export function Field({
  id,
  label,
  hint,
  error,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="ink:flex ink:flex-col ink:gap-1.5">
      <label
        htmlFor={id}
        className="ink:text-small ink:font-medium ink:text-ink"
      >
        {label}
      </label>
      {children}
      {error ? (
        <p
          id={`${id}-error`}
          className="ink:flex ink:items-start ink:gap-1 ink:text-small ink:font-medium ink:text-ink"
        >
          <CircleAlert
            aria-hidden="true"
            className="ink:mt-px ink:size-3 ink:shrink-0"
          />
          <span>{error}</span>
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="ink:text-small ink:text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/* ---------------------------------- Display -------------------------------- */

export function Chip({
  children,
  removeLabel,
  className,
}: {
  children: ReactNode;
  removeLabel?: string;
  className?: string;
}) {
  return (
    <span
      className={clsx(
        "ink:inline-flex ink:items-center ink:gap-1 ink:rounded-tag ink:border ink:border-control ink:bg-paper ink:text-[0.6875rem] ink:leading-none ink:font-medium ink:text-ink ink:whitespace-nowrap",
        removeLabel ? "ink:h-7 ink:pr-0.5 ink:pl-2.5" : "ink:h-6 ink:px-2",
        className,
      )}
    >
      {children}
      {removeLabel ? (
        <button
          type="button"
          aria-label={removeLabel}
          className="ink:relative ink:-my-1 ink:inline-flex ink:size-6 ink:items-center ink:justify-center ink:rounded-tag ink:text-muted ink-transition ink:hover:bg-wash ink:hover:text-ink"
        >
          <X aria-hidden="true" className="ink:size-3" />
        </button>
      ) : null}
    </span>
  );
}

export function Avatar({
  initials,
  name,
  size = "sm",
  decorative = false,
  className,
}: {
  initials: string;
  name?: string;
  size?: "xs" | "sm" | "md" | "lg";
  decorative?: boolean;
  className?: string;
}) {
  const dimensions = {
    xs: "ink:size-6 ink:text-[0.625rem]",
    sm: "ink:size-7 ink:text-[0.6875rem]",
    md: "ink:size-8 ink:text-[0.75rem]",
    lg: "ink:size-10 ink:text-[0.8125rem]",
  }[size];

  return (
    <span
      title={name}
      aria-hidden={decorative ? "true" : undefined}
      aria-label={decorative ? undefined : name}
      className={clsx(
        "ink:inline-flex ink:shrink-0 ink:items-center ink:justify-center ink:rounded-tag ink:border ink:border-line ink:bg-wash ink:font-semibold ink:tracking-[0.02em] ink:text-ink-2",
        dimensions,
        className,
      )}
    >
      {initials}
    </span>
  );
}

export function Separator({
  orientation = "horizontal",
  className,
}: {
  orientation?: "horizontal" | "vertical";
  className?: string;
}) {
  return (
    <div
      role="separator"
      aria-orientation={orientation}
      className={clsx(
        "ink:bg-line",
        orientation === "horizontal"
          ? "ink:h-px ink:w-full"
          : "ink:h-full ink:w-px",
        className,
      )}
    />
  );
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={clsx("ink-skeleton ink:block", className)}
    />
  );
}

export function Spinner({
  className,
  label,
}: {
  className?: string;
  label?: string;
}) {
  return (
    <span className="ink:inline-flex ink:items-center ink:gap-2">
      <LoaderCircle
        aria-hidden="true"
        className={clsx("ink:size-4 ink:animate-spin", className)}
      />
      {label ? <span>{label}</span> : null}
    </span>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="ink:inline-flex ink:h-6 ink:min-w-6 ink:items-center ink:justify-center ink:rounded-[4px] ink:border ink:border-line ink:bg-paper ink:px-1.5 ink:text-[0.625rem] ink:font-medium ink:text-muted">
      {children}
    </kbd>
  );
}

export function RelativeTime({
  iso,
  relative,
  absolute,
  className,
}: {
  iso: string;
  relative: string;
  absolute: string;
  className?: string;
}) {
  return (
    <time
      dateTime={iso}
      title={absolute}
      aria-label={absolute}
      className={clsx("ink-num ink:text-small ink:text-muted", className)}
    >
      {relative}
    </time>
  );
}
