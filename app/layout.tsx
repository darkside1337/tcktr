import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import "./globals.css";

import { BootScript } from "../components/shared/boot-script";
import { ThemeProvider } from "../components/shared/theme-provider";
import { TooltipProvider } from "../components/ui/tooltip";
import { sen } from "../i18n/fonts";
import { directionForLocale, intlLocaleForAppLocale } from "../i18n/config";
import { getResolvedAppLocale } from "../lib/i18n/server";

export const metadata: Metadata = {
  title: "Tcktr",
  description: "Ticketing for small support teams.",
};

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const appLocale = await getResolvedAppLocale();
  const locale = intlLocaleForAppLocale(appLocale);
  const direction = directionForLocale(appLocale);

  return (
    <html
      lang={locale}
      dir={direction}
      suppressHydrationWarning
      className={sen.variable}
    >
      <body className="bg-background font-sans text-foreground antialiased">
        <BootScript />
        <ThemeProvider>
          <NextIntlClientProvider messages={null}>
            <TooltipProvider>{children}</TooltipProvider>
          </NextIntlClientProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
