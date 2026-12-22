"use client";

import { Moon, Sun } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "cn";

export type ThemeChoice = "dark" | "light";

type ThemeToggleControlProps = {
  labelledBy?: string;
  value?: ThemeChoice | null;
  onChange?: (next: ThemeChoice) => void;
};

const OPTION =
  "inline-flex h-8 min-h-8 cursor-pointer items-center gap-2 rounded-md px-3 text-[13px] leading-5 transition-colors focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring pointer-coarse:min-h-11";

// The two-option reading control: a native radio group so arrow keys move the
// selection without a second key handler. The crescent Dark and sun Light
// labels carry the state in text, not colour alone.
export function ThemeToggleControl({
  labelledBy = "account-colour-theme-label",
  value = null,
  onChange,
}: ThemeToggleControlProps) {
  const t = useTranslations("Account");

  return (
    <div
      role="radiogroup"
      aria-labelledby={labelledBy}
      className="inline-flex w-fit items-center rounded-md border border-control bg-transparent p-px"
    >
      <label
        data-theme-choice="dark"
        className={cn(
          OPTION,
          value === "dark"
            ? "bg-secondary font-semibold text-foreground"
            : "text-muted-foreground",
        )}
      >
        <input
          type="radio"
          name="theme"
          value="dark"
          checked={value === "dark"}
          onChange={() => onChange?.("dark")}
          className="sr-only"
        />
        <Moon
          aria-hidden="true"
          strokeWidth={1.5}
          className="size-4 shrink-0"
        />
        <span>{t("appearance.dark")}</span>
      </label>
      <label
        data-theme-choice="light"
        className={cn(
          OPTION,
          value === "light"
            ? "bg-secondary font-semibold text-foreground"
            : "text-muted-foreground",
        )}
      >
        <input
          type="radio"
          name="theme"
          value="light"
          checked={value === "light"}
          onChange={() => onChange?.("light")}
          className="sr-only"
        />
        <Sun aria-hidden="true" strokeWidth={1.5} className="size-4 shrink-0" />
        <span>{t("appearance.light")}</span>
      </label>
    </div>
  );
}
