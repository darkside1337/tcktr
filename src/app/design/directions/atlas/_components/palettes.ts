/**
 * atlas colourways.
 *
 * The structure, type, spacing, radii and accent discipline are identical in
 * all three. Only the surface stack, the neutral temperature and the accent
 * hues change. Every ratio published by the guide is computed from these hexes
 * by `ratio`, so a palette edit can never leave a stale number behind.
 */

export type PaletteId = "day" | "clay" | "dusk";

export interface Palette {
  id: PaletteId;
  label: string;
  thesis: string;
  note: string;
  snow: string;
  fog: string;
  mist: string;
  silver: string;
  line: string;
  ink: string;
  graphite: string;
  smoke: string;
  ash: string;
  charcoal: string;
  charcoalHover: string;
  charcoalActive: string;
  emerald: string;
  cobalt: string;
  coral: string;
  scrim: string;
}

export const PALETTES: Record<PaletteId, Palette> = {
  day: {
    id: "day",
    label: "Day",
    thesis:
      "An open atlas under pale daylight: layered cool off-whites, humanist type, colour as punctuation.",
    note: "The original cool daylight reading, with a deeper four-step stack than the first pass.",
    snow: "#ffffff",
    fog: "#eef2f9",
    mist: "#e2e8f3",
    silver: "#cfd7e5",
    line: "#6c7889",
    ink: "#1f2530",
    graphite: "#414a59",
    smoke: "#596475",
    ash: "#6a7586",
    charcoal: "#232a36",
    charcoalHover: "#333c4b",
    charcoalActive: "#171c25",
    emerald: "#1c7d55",
    cobalt: "#1f57c0",
    coral: "#ad3a2e",
    scrim: "rgb(31 37 48 / 0.45)",
  },
  clay: {
    id: "clay",
    label: "Clay",
    thesis:
      "The same atlas at golden hour: warm sand layered under cream, with pine and petrol as punctuation.",
    note: "The same geometry and type, moved onto a warm paper stack. No sepia tint on the accents.",
    snow: "#fffdf7",
    fog: "#f4ecdd",
    mist: "#e9dcc6",
    silver: "#d8c7ad",
    line: "#7a684f",
    ink: "#291f15",
    graphite: "#4a3d2d",
    smoke: "#665645",
    ash: "#6f5e49",
    charcoal: "#2e2418",
    charcoalHover: "#40331f",
    charcoalActive: "#1d160e",
    emerald: "#3a6a45",
    cobalt: "#2c5f74",
    coral: "#a63f2b",
    scrim: "rgb(41 31 21 / 0.45)",
  },
  dusk: {
    id: "dusk",
    label: "Dusk",
    thesis:
      "The atlas after sunset: blue dusk layered off-white, with deep teal and indigo as punctuation.",
    note: "The coolest and deepest of the three; the same stack, read at the blue end of daylight.",
    snow: "#fdfdff",
    fog: "#e9edf7",
    mist: "#dbe1ee",
    silver: "#c8d0e0",
    line: "#68748c",
    ink: "#1b2030",
    graphite: "#3b4357",
    smoke: "#545e73",
    ash: "#626d85",
    charcoal: "#202637",
    charcoalHover: "#2f374c",
    charcoalActive: "#141824",
    emerald: "#2c6f60",
    cobalt: "#3b4fb3",
    coral: "#a83a4c",
    scrim: "rgb(27 32 48 / 0.5)",
  },
};

export const PALETTE_ORDER: PaletteId[] = ["day", "clay", "dusk"];

const channel = (value: number) => {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

const luminance = (hex: string) => {
  const clean = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) =>
    channel(Number.parseInt(clean.slice(i, i + 2), 16)),
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

export const contrast = (a: string, b: string) => {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
};

/** "13.70:1" — the published form in the guide. */
export const ratio = (a: string, b: string) => `${contrast(a, b).toFixed(2)}:1`;

export const routeFor = (id: PaletteId) =>
  id === "day" ? "/design/directions/atlas" : `/design/directions/atlas/${id}`;
