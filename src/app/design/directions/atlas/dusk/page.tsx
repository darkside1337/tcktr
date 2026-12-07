import type { Metadata } from "next";

import AtlasGuide from "../_components/atlas-guide";

export const metadata: Metadata = {
  title: "Atlas · Dusk — design direction · Tcktr",
  description:
    "Atlas, dusk colourway: the same four-step stack read at the blue end of daylight, with teal and indigo as punctuation.",
};

export default function AtlasDuskPage() {
  return (
    <div
      data-palette="dusk"
      className="atlas:min-h-screen atlas:bg-fog atlas:text-ink"
    >
      <AtlasGuide palette="dusk" />
    </div>
  );
}
