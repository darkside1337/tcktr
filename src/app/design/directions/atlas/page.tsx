import type { Metadata } from "next";

import AtlasGuide from "./_components/atlas-guide";

export const metadata: Metadata = {
  title: "Atlas · Day — design direction · Tcktr",
  description:
    "Atlas, day colourway: a four-step cool off-white stack, Sen, and emerald and cobalt as punctuation.",
};

export default function AtlasDayPage() {
  return (
    <div
      data-palette="day"
      className="atlas:min-h-screen atlas:bg-fog atlas:text-ink"
    >
      <AtlasGuide palette="day" />
    </div>
  );
}
