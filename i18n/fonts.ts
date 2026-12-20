import { IBM_Plex_Sans_Arabic, Sen } from "next/font/google";

export const sen = Sen({
  subsets: ["latin"],
  variable: "--font-sen",
  display: "swap",
});

// Arabic is self-hosted by next/font and scoped to :lang(ar) in globals.css.
// preload: false keeps the Arabic files off English pages; the browser only
// fetches them when Arabic glyphs actually render.
export const arabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-arabic",
  display: "swap",
  preload: false,
});
