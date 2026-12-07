import type { Metadata } from "next";
import Link from "next/link";

import { PALETTES } from "./atlas/_components/palettes";

import styles from "./index.module.css";

export const metadata: Metadata = {
  title: "Design directions — Tcktr",
};

const directions = [
  {
    name: "Atlas · Day",
    href: "/design/directions/atlas",
    thesis: PALETTES.day.thesis,
    note: "Colourway 1 of 3 · cool daylight, deeper four-step stack",
  },
  {
    name: "Atlas · Clay",
    href: "/design/directions/atlas/clay",
    thesis: PALETTES.clay.thesis,
    note: "Colourway 2 of 3 · warm paper, pine and petrol",
  },
  {
    name: "Atlas · Dusk",
    href: "/design/directions/atlas/dusk",
    thesis: PALETTES.dusk.thesis,
    note: "Colourway 3 of 3 · blue dusk, teal and indigo",
  },
  {
    name: "ink",
    href: "/design/directions/ink",
    thesis:
      "Ink on paper: an editorial control room where hierarchy is type weight and rules, not colour.",
    note: "Separate direction · dense, greyscale, hairline-led",
  },
];

export default function DesignDirectionsPage() {
  return (
    <main className={styles.page}>
      <h1>Tcktr design directions</h1>
      <p>
        Atlas is one design system shown in three colourways; every variant
        carries the same type, density, radii and accent discipline, and changes
        only the surface stack and the two punctuation hues. Ink is the other
        direction still in review.
      </p>
      <p>
        Each guide renders the same fixture, so panels and controls can be
        compared element for element. The chosen route becomes the reference;
        the rest are removed.
      </p>

      <ul>
        {directions.map((direction) => (
          <li key={direction.href}>
            <h2>
              <Link href={direction.href}>{direction.name}</Link>
            </h2>
            <p>{direction.thesis}</p>
            <small>{direction.note}</small>
          </li>
        ))}
      </ul>
    </main>
  );
}
