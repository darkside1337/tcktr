import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import { DirectionProvider } from "@base-ui/react/direction-provider";
import "./globals.css";

import { AppReady } from "@/components/shared/app-ready";
import { BootScript } from "@/components/shared/boot-script";
import { ThemeProvider } from "@/components/shared/theme-provider";
import { TooltipProvider } from "@/components/ui/tooltip";
import { arabic, sen } from "@/i18n/fonts";
import { directionForLocale, htmlLangForLocale } from "@/i18n/config";
import { pickClientMessages } from "@/lib/i18n/client-messages";
import { getResolvedAppLocale } from "@/lib/i18n/request-locale";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Common.metadata");
  return {
    title: t("title"),
    description: t("description"),
  };
}

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const appLocale = await getResolvedAppLocale();
  const lang = htmlLangForLocale(appLocale);
  const direction = directionForLocale(appLocale);
  const messages = pickClientMessages(await getMessages());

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
            <NextIntlClientProvider messages={messages}>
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
