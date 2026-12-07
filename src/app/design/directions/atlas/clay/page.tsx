import type { Metadata } from "next";

import AtlasGuide from "../_components/atlas-guide";

export const metadata: Metadata = {
  title: "Atlas · Clay — design direction · Tcktr",
  description:
    "Atlas, clay colourway: the same four-step stack moved onto warm paper, with pine and petrol as punctuation.",
};

export default function AtlasClayPage() {
  return (
    <div
      data-palette="clay"
      className="atlas:min-h-screen atlas:bg-fog atlas:text-ink"
    >
      <AtlasGuide palette="clay" />
    </div>
  );
}
