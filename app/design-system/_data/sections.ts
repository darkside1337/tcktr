export const SECTIONS = [
  { id: "identity", label: "Identity", number: "01", reviewed: "13 Dec 2026" },
  { id: "logo", label: "Logo", number: "02", reviewed: "13 Dec 2026" },
  { id: "colors", label: "Colors", number: "03", reviewed: "13 Dec 2026" },
  {
    id: "typography",
    label: "Typography",
    number: "04",
    reviewed: "13 Dec 2026",
  },
  {
    id: "foundations",
    label: "Foundations",
    number: "05",
    reviewed: "13 Dec 2026",
  },
  { id: "controls", label: "Controls", number: "06", reviewed: "13 Dec 2026" },
  { id: "states", label: "States", number: "07", reviewed: "13 Dec 2026" },
  { id: "extended", label: "Extended", number: "08", reviewed: "13 Dec 2026" },
  { id: "product", label: "Product", number: "09", reviewed: "13 Dec 2026" },
  { id: "screens", label: "Screens", number: "10", reviewed: "13 Dec 2026" },
  {
    id: "accessibility",
    label: "Accessibility",
    number: "11",
    reviewed: "13 Dec 2026",
  },
  { id: "do-dont", label: "Do / Don’t", number: "12", reviewed: "13 Dec 2026" },
  { id: "tokens", label: "Tokens", number: "13", reviewed: "13 Dec 2026" },
  {
    id: "iconography",
    label: "Iconography",
    number: "14",
    reviewed: "13 Dec 2026",
  },
  { id: "motion", label: "Motion", number: "15", reviewed: "13 Dec 2026" },
  { id: "usage", label: "Usage", number: "16", reviewed: "13 Dec 2026" },
  {
    id: "deprecated",
    label: "Deprecated",
    number: "17",
    reviewed: "13 Dec 2026",
  },
] as const;

export type SectionId = (typeof SECTIONS)[number]["id"];

export const SECTION_META: Record<
  SectionId,
  { label: string; number: string; reviewed: string }
> = Object.fromEntries(
  SECTIONS.map(({ id, label, number, reviewed }) => [
    id,
    { label, number, reviewed },
  ]),
) as Record<SectionId, { label: string; number: string; reviewed: string }>;
