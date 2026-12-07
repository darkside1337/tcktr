import type { Metadata } from "next";
import { Inter } from "next/font/google";

import "./theme.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "ink — Tcktr design direction",
  description:
    "An editorial control room: white canvas, ink type, hairline rules and a density built for a support queue.",
};

export default function InkLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className={`${inter.variable} ink-root`}>
      <a
        href="#guide"
        className="ink:sr-only ink:focus:not-sr-only ink:focus:fixed ink:focus:top-4 ink:focus:left-4 ink:focus:z-50 ink:focus:rounded-control ink:focus:border ink:focus:border-ink ink:focus:bg-paper ink:focus:px-3 ink:focus:py-2 ink:focus:text-body ink:focus:font-medium"
      >
        Skip to the guide
      </a>
      {children}
    </div>
  );
}
