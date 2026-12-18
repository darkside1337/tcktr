import type { Metadata } from "next";
import { Sen } from "next/font/google";
import "./globals.css";

import { BootScript } from "../components/shared/boot-script";
import { ThemeProvider } from "../components/shared/theme-provider";
import { TooltipProvider } from "../components/ui/tooltip";

const sen = Sen({
  subsets: ["latin"],
  variable: "--font-sen",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Tcktr",
  description: "Ticketing for small support teams.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-GB" suppressHydrationWarning className={sen.variable}>
      <body className="bg-background font-sans text-foreground antialiased">
        <BootScript />
        <ThemeProvider>
          <TooltipProvider>{children}</TooltipProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
