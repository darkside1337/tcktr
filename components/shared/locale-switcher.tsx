"use client";

import { useState } from "react";
import { cn } from "cn";
import { LOCALE_OPTIONS, type AppLocale } from "@/i18n/config";
import { setLocaleAction } from "@/lib/i18n/actions";

type LocaleSwitcherProps = {
  locale: AppLocale;
  label: string;
};

const OPTION =
  "inline-flex h-8 min-h-8 cursor-pointer items-center gap-2 rounded-md px-3 text-[13px] leading-5 transition-colors focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring pointer-coarse:min-h-11";

// Two native radios keep arrow-key behaviour for free; each endonym label
// carries its own lang so a screen reader pronounces it in that language.
export function LocaleSwitcher({ locale, label }: LocaleSwitcherProps) {
  const [pending, setPending] = useState<AppLocale | null>(null);

  async function choose(next: AppLocale) {
    if (next === locale || pending !== null) return;
    setPending(next);
    try {
      const result = await setLocaleAction(next);
      if (result.ok) {
        // Full document reload of the current URL: the query string survives
        // and the server re-renders every message from the new cookie.
        window.location.reload();
        return;
      }
    } catch {
      // A rejected action (network or server failure) leaves the current
      // locale in place; swallow it so the event handler cannot leak an
      // unhandled rejection.
    } finally {
      setPending(null);
    }
  }

  return (
    <div
      role="radiogroup"
      aria-label={label}
      aria-busy={pending !== null}
      className="inline-flex w-fit items-center rounded-md border border-control bg-transparent p-px"
    >
      {LOCALE_OPTIONS.map((option) => (
        <label
          key={option.locale}
          lang={option.lang}
          className={cn(
            OPTION,
            locale === option.locale
              ? "bg-secondary font-semibold text-foreground"
              : "text-muted-foreground",
            pending !== null && "cursor-not-allowed opacity-70",
          )}
        >
          <input
            type="radio"
            name="locale"
            value={option.locale}
            checked={locale === option.locale}
            onChange={() => void choose(option.locale)}
            disabled={pending !== null}
            className="sr-only"
          />
          <span>{option.label}</span>
        </label>
      ))}
    </div>
  );
}
