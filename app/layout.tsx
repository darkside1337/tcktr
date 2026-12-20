import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { DirectionProvider } from "@base-ui/react/direction-provider";
import "./globals.css";

import { AppReady } from "@/components/shared/app-ready";
import { BootScript } from "@/components/shared/boot-script";
import { ThemeProvider } from "@/components/shared/theme-provider";
import { TooltipProvider } from "@/components/ui/tooltip";
import { arabic, sen } from "@/i18n/fonts";
import { directionForLocale, htmlLangForLocale } from "@/i18n/config";
import { getResolvedAppLocale } from "@/lib/i18n/request-locale";

export const metadata: Metadata = {
  title: "Tcktr",
  description: "Ticketing for small support teams.",
};

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const appLocale = await getResolvedAppLocale();
  const lang = htmlLangForLocale(appLocale);
  const direction = directionForLocale(appLocale);

  return (
    <html
      lang={lang}
      dir={direction}
      suppressHydrationWarning
      className={`${sen.variable} ${arabic.variable}`}
    >
      <body className="bg-background font-sans text-foreground antialiased">
        <BootScript />
        <DirectionProvider direction={direction}>
          <ThemeProvider>
            <NextIntlClientProvider messages={null}>
              <TooltipProvider>
                {children}
                {/* Last child so its effect runs after the page's own effects. */}
                <AppReady />
              </TooltipProvider>
            </NextIntlClientProvider>
          </ThemeProvider>
        </DirectionProvider>
      </body>
    </html>
  );
}
