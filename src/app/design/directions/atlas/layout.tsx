import type { Metadata } from "next";
import { Sen } from "next/font/google";
import type { ReactNode } from "react";

import "./theme.css";

const sen = Sen({
  subsets: ["latin"],
  variable: "--font-atlas-sen",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Atlas — design direction · Tcktr",
  description:
    "A design-system reference guide for atlas: an open atlas under pale daylight, built on a four-step surface stack, Sen, and two punctuation accents.",
};

export default function AtlasLayout({ children }: { children: ReactNode }) {
  return (
    <div
      className={`${sen.variable} atlas-root atlas:min-h-screen atlas:font-sen`}
    >
      {children}
    </div>
  );
}
