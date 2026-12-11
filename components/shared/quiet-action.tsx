"use client";

import { cn } from "cn";

type QuietActionProps = {
  children: React.ReactNode;
  onClick?: () => void;
  href?: string;
  disabled?: boolean;
  className?: string;
};

// A low-emphasis inline action: text weight and colour only, no fill. It stays
// a real button or link so it keeps its keyboard and screen-reader semantics.
export function QuietAction({
  children,
  onClick,
  href,
  disabled,
  className,
}: QuietActionProps) {
  const classes = cn(
    "inline-flex min-h-6 items-center rounded-md text-[13px] leading-5 font-medium text-muted-foreground underline-offset-2 transition-colors hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:text-disabled [@media(pointer:coarse)]:min-h-11",
    className,
  );

  if (href) {
    return (
      <a href={href} className={classes}>
        {children}
      </a>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={classes}
    >
      {children}
    </button>
  );
}
