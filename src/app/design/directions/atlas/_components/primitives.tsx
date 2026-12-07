import { clsx } from "cn";
import { Check, ChevronDown } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

/* ---------------------------------------------------------------------------
 * Button
 * ------------------------------------------------------------------------- */

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
type ButtonSize = "sm" | "md" | "lg";

const buttonBase =
  "atlas-focus atlas:inline-flex atlas:items-center atlas:justify-center atlas:gap-2 atlas:whitespace-nowrap atlas:rounded-pill atlas:border atlas:font-medium atlas:transition-colors atlas:duration-150 atlas:disabled:pointer-events-none atlas:disabled:border-silver atlas:disabled:bg-mist atlas:disabled:text-ash";

const buttonVariants: Record<ButtonVariant, string> = {
  primary:
    "atlas:border-transparent atlas:bg-charcoal atlas:text-snow atlas:hover:bg-charcoal-hover atlas:active:bg-charcoal-active",
  secondary:
    "atlas:border-line atlas:bg-snow atlas:text-ink atlas:hover:bg-fog atlas:active:bg-mist",
  ghost:
    "atlas:border-transparent atlas:bg-transparent atlas:text-ink atlas:hover:bg-mist atlas:active:bg-silver",
  danger:
    "atlas:border-coral atlas:bg-snow atlas:text-coral atlas:hover:bg-fog atlas:active:bg-mist",
};

const buttonSizes: Record<ButtonSize, string> = {
  sm: "atlas:min-h-7 atlas:px-3 atlas:text-caption atlas:leading-caption",
  md: "atlas:min-h-9 atlas:px-4 atlas:text-caption atlas:leading-caption",
  lg: "atlas:min-h-11 atlas:px-5 atlas:text-body atlas:leading-body-tight",
};

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  className,
  children,
  ...props
}: ComponentProps<"button"> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}) {
  return (
    <button
      type="button"
      {...props}
      aria-busy={loading || undefined}
      className={clsx(
        buttonBase,
        buttonVariants[variant],
        buttonSizes[size],
        "atlas:aria-pressed:border-line atlas:aria-pressed:bg-mist atlas:aria-pressed:text-ink",
        className,
      )}
    >
      {loading ? <Spinner decorative className="atlas:size-3.5" /> : null}
      {children}
    </button>
  );
}

export function IconButton({
  label,
  className,
  children,
  ...props
}: ComponentProps<"button"> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      {...props}
      className={clsx(
        "atlas-focus atlas:inline-flex atlas:size-9 atlas:items-center atlas:justify-center atlas:rounded-pill atlas:border atlas:border-transparent atlas:bg-transparent atlas:text-graphite atlas:transition-colors atlas:duration-150 atlas:hover:bg-mist atlas:hover:text-ink atlas:active:bg-silver",
        className,
      )}
    >
      {children}
    </button>
  );
}

/* ---------------------------------------------------------------------------
 * Form controls
 * ------------------------------------------------------------------------- */

const controlBase =
  "atlas-focus atlas:w-full atlas:min-w-0 atlas:rounded-inline atlas:border atlas:bg-snow atlas:text-body atlas:leading-body-tight atlas:text-ink atlas:placeholder:text-smoke atlas:transition-colors atlas:duration-150";

export function Input({
  invalid = false,
  className,
  ...props
}: ComponentProps<"input"> & { invalid?: boolean }) {
  return (
    <input
      {...props}
      aria-invalid={invalid || undefined}
      className={clsx(
        controlBase,
        "atlas:min-h-9 atlas:px-3",
        invalid
          ? "atlas:border-coral atlas:hover:border-coral"
          : "atlas:border-line atlas:hover:border-graphite atlas:focus:border-cobalt",
        "atlas:read-only:border-line atlas:read-only:bg-fog atlas:read-only:text-graphite",
        "atlas:disabled:cursor-not-allowed atlas:disabled:border-silver atlas:disabled:bg-mist atlas:disabled:text-ash",
        className,
      )}
    />
  );
}

export function Textarea({
  invalid = false,
  className,
  ...props
}: ComponentProps<"textarea"> & { invalid?: boolean }) {
  return (
    <textarea
      {...props}
      aria-invalid={invalid || undefined}
      className={clsx(
        controlBase,
        "atlas:min-h-24 atlas:resize-y atlas:px-3 atlas:py-2.5",
        invalid
          ? "atlas:border-coral"
          : "atlas:border-line atlas:hover:border-graphite atlas:focus:border-cobalt",
        "atlas:read-only:border-line atlas:read-only:bg-fog atlas:read-only:text-graphite",
        "atlas:disabled:cursor-not-allowed atlas:disabled:border-silver atlas:disabled:bg-mist atlas:disabled:text-ash",
        className,
      )}
    />
  );
}

export function Select({
  className,
  children,
  ...props
}: ComponentProps<"select">) {
  return (
    <span className="atlas:relative atlas:block atlas:min-w-0">
      <select
        {...props}
        className={clsx(
          controlBase,
          "atlas:min-h-9 atlas:appearance-none atlas:border-line atlas:py-0 atlas:pr-9 atlas:pl-3 atlas:hover:border-graphite atlas:focus:border-cobalt atlas:disabled:cursor-not-allowed atlas:disabled:border-silver atlas:disabled:bg-mist atlas:disabled:text-ash",
          className,
        )}
      >
        {children}
      </select>
      <ChevronDown
        aria-hidden="true"
        strokeWidth={1.5}
        className="atlas:pointer-events-none atlas:absolute atlas:top-1/2 atlas:right-3 atlas:size-4 atlas:-translate-y-1/2 atlas:text-smoke"
      />
    </span>
  );
}

export function Checkbox({
  label,
  id,
  className,
  ...props
}: ComponentProps<"input"> & { label: ReactNode }) {
  return (
    <label
      htmlFor={id}
      className={clsx(
        "atlas:inline-flex atlas:items-start atlas:gap-2.5 atlas:text-body atlas:leading-body atlas:text-ink",
        className,
      )}
    >
      <span className="atlas:relative atlas:mt-0.5 atlas:inline-flex atlas:size-4 atlas:shrink-0">
        <input
          id={id}
          type="checkbox"
          {...props}
          className="atlas-focus atlas:peer atlas:size-4 atlas:appearance-none atlas:rounded-inline atlas:border atlas:border-line atlas:bg-snow atlas:transition-colors atlas:duration-150 atlas:checked:border-charcoal atlas:checked:bg-charcoal atlas:disabled:cursor-not-allowed atlas:disabled:border-silver atlas:disabled:bg-mist"
        />
        <Check
          aria-hidden="true"
          strokeWidth={2.5}
          className="atlas:pointer-events-none atlas:absolute atlas:inset-0 atlas:m-auto atlas:size-3 atlas:text-snow atlas:opacity-0 atlas:peer-checked:opacity-100 atlas:peer-disabled:text-ash"
        />
      </span>
      <span className="atlas:min-w-0">{label}</span>
    </label>
  );
}

export function Field({
  id,
  label,
  hint,
  error,
  required = false,
  children,
  className,
}: {
  id: string;
  label: string;
  hint?: ReactNode;
  error?: ReactNode;
  required?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={clsx("atlas:min-w-0", className)}>
      <div className="atlas:mb-1.5 atlas:flex atlas:items-baseline atlas:justify-between atlas:gap-3">
        <label
          htmlFor={id}
          className="atlas:text-caption atlas:leading-caption atlas:font-medium atlas:text-ink"
        >
          {label}
          {required ? (
            <span className="atlas:ml-1 atlas:text-coral" aria-hidden="true">
              *
            </span>
          ) : null}
        </label>
        {hint ? (
          <span className="atlas:text-caption atlas:leading-caption atlas:text-smoke">
            {hint}
          </span>
        ) : null}
      </div>
      {children}
      {error ? (
        <p
          id={`${id}-error`}
          className="atlas:mt-1.5 atlas:flex atlas:items-start atlas:gap-1.5 atlas:text-caption atlas:leading-caption atlas:text-coral"
        >
          <span
            aria-hidden="true"
            className="atlas:mt-1 atlas:size-1.5 atlas:shrink-0 atlas:rounded-full atlas:bg-coral"
          />
          <span>{error}</span>
        </p>
      ) : null}
    </div>
  );
}

/* ---------------------------------------------------------------------------
 * Small pieces
 * ------------------------------------------------------------------------- */

export function Chip({
  children,
  icon,
  removable = false,
  className,
}: {
  children: ReactNode;
  icon?: ReactNode;
  removable?: boolean;
  className?: string;
}) {
  return (
    <span
      className={clsx(
        "atlas:inline-flex atlas:min-h-6 atlas:items-center atlas:gap-1.5 atlas:rounded-pill atlas:border atlas:border-silver atlas:bg-mist atlas:px-2.5 atlas:py-0.5 atlas:text-caption atlas:leading-caption atlas:whitespace-nowrap atlas:text-ink",
        className,
      )}
    >
      {icon}
      {children}
      {removable ? (
        <button
          type="button"
          aria-label={`Remove ${typeof children === "string" ? children : "filter"}`}
          className="atlas-focus atlas:ml-0.5 atlas:inline-flex atlas:size-6 atlas:items-center atlas:justify-center atlas:rounded-pill atlas:text-smoke atlas:hover:bg-silver atlas:hover:text-ink"
        >
          <span
            aria-hidden="true"
            className="atlas:text-body atlas:leading-none"
          >
            ×
          </span>
        </button>
      ) : null}
    </span>
  );
}

export function Avatar({
  initials,
  size = "md",
  className,
}: {
  initials: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={clsx(
        "atlas:inline-flex atlas:shrink-0 atlas:items-center atlas:justify-center atlas:rounded-full atlas:bg-mist atlas:font-semibold atlas:text-graphite",
        size === "sm" && "atlas:size-6 atlas:text-caption",
        size === "md" && "atlas:size-8 atlas:text-caption",
        size === "lg" && "atlas:size-10 atlas:text-caption",
        className,
      )}
    >
      {initials}
    </span>
  );
}

export function Separator({ className }: { className?: string }) {
  return (
    <hr
      className={clsx(
        "atlas:border-0 atlas:border-t atlas:border-silver",
        className,
      )}
    />
  );
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={clsx(
        "atlas:block atlas:animate-pulse atlas:rounded-inline atlas:bg-mist",
        className,
      )}
    />
  );
}

export function Spinner({
  label = "Loading",
  decorative = false,
  className,
}: {
  label?: string;
  decorative?: boolean;
  className?: string;
}) {
  if (decorative) {
    return (
      <span
        aria-hidden="true"
        className={clsx(
          "atlas:inline-block atlas:size-4 atlas:animate-spin atlas:rounded-full atlas:border-2 atlas:border-silver atlas:border-t-charcoal",
          className,
        )}
      />
    );
  }

  return (
    <span
      role="status"
      className="atlas:inline-flex atlas:items-center atlas:gap-2"
    >
      <span
        aria-hidden="true"
        className={clsx(
          "atlas:inline-block atlas:size-4 atlas:animate-spin atlas:rounded-full atlas:border-2 atlas:border-silver atlas:border-t-charcoal",
          className,
        )}
      />
      <span className="atlas:text-caption atlas:leading-caption atlas:text-graphite">
        {label}
      </span>
    </span>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="atlas:rounded-inline atlas:border atlas:border-silver atlas:bg-fog atlas:px-1.5 atlas:py-0.5 atlas:font-mono atlas:text-caption atlas:leading-caption atlas:text-smoke">
      {children}
    </kbd>
  );
}
