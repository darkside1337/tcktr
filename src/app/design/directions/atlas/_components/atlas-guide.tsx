import { clsx } from "cn";
import {
  Bell,
  CircleCheck,
  Lock,
  Paperclip,
  Search,
  ArrowUp,
} from "lucide-react";
import {
  PRIORITIES,
  STATUSES,
  auditEvents,
  conversation,
  invitations,
  organisation,
  tickets,
  type EmptyStateId,
} from "../../_shared/content";
import {
  Code,
  GuideNav,
  Panel,
  Prose,
  Section,
  Specimen,
  Subhead,
  Swatch,
  TableShell,
  Td,
  Th,
  swatchClass,
} from "./guide";
import {
  Avatar,
  Button,
  Checkbox,
  Chip,
  Field,
  IconButton,
  Input,
  Kbd,
  Select,
  Separator,
  Skeleton,
  Spinner,
  Textarea,
} from "./primitives";
import {
  AccessDenied,
  AuditRow,
  ConfirmDialog,
  ContextRail,
  Composer,
  EmptyState,
  FilterBar,
  InternalNote,
  InvitationRow,
  MemberRow,
  Message,
  NotificationPanel,
  Pagination,
  PriorityProof,
  QueueTable,
  StatusProof,
  TicketHeader,
} from "./product";
import {
  CustomerListComposition,
  CustomerTicketComposition,
  NarrowQueueComposition,
  StaffQueueComposition,
  StaffTicketComposition,
} from "./composition";
import { StateMatrix } from "./state-matrix";
import {
  PALETTES,
  PALETTE_ORDER,
  ratio,
  routeFor,
  type Palette,
  type PaletteId,
} from "./palettes";

/* ---------------------------------------------------------------------------
 * Content tables
 * ------------------------------------------------------------------------- */

const surfacesFor = (p: Palette) =>
  [
    {
      token: "snow",
      name: "Snow",
      hex: p.snow,
      use: "Paper: panels, rows, dialogs",
    },
    {
      token: "fog",
      name: "Fog",
      hex: p.fog,
      use: "Canvas: the page itself",
    },
    {
      token: "mist",
      name: "Mist",
      hex: p.mist,
      use: "Inset: rails, chips, notes",
    },
    {
      token: "silver",
      name: "Silver",
      hex: p.silver,
      use: "Hairline: dividers only",
    },
  ] as const;

const coloursFor = (p: Palette) =>
  [
    {
      role: "Canvas",
      token: "fog",
      hex: p.fog,
      use: "Page background; the space between panels",
      contrast: `Ink ${ratio(p.ink, p.fog)}`,
    },
    {
      role: "Paper",
      token: "snow",
      hex: p.snow,
      use: "Panels, table rows, dialog surfaces",
      contrast: `Ink ${ratio(p.ink, p.snow)}`,
    },
    {
      role: "Inset",
      token: "mist",
      hex: p.mist,
      use: "Context rail, chips, notes, table header",
      contrast: `Ink ${ratio(p.ink, p.mist)}`,
    },
    {
      role: "Hairline",
      token: "silver",
      hex: p.silver,
      use: "1px dividers; never a control boundary",
      contrast: `${ratio(p.silver, p.fog)}–${ratio(p.silver, p.snow)} · decorative`,
    },
    {
      role: "Control line",
      token: "line",
      hex: p.line,
      use: "Input, select and textarea boundaries",
      contrast: `${ratio(p.line, p.snow)} on snow`,
    },
    {
      role: "Primary ink",
      token: "ink",
      hex: p.ink,
      use: "Body, headings, subjects",
      contrast: `${ratio(p.ink, p.snow)} on snow`,
    },
    {
      role: "Secondary",
      token: "graphite",
      hex: p.graphite,
      use: "Supporting copy, labels, table cells",
      contrast: `${ratio(p.graphite, p.snow)} on snow`,
    },
    {
      role: "Muted",
      token: "smoke",
      hex: p.smoke,
      use: "Captions, placeholders, metadata",
      contrast: `${ratio(p.smoke, p.snow)} on snow`,
    },
    {
      role: "Disabled",
      token: "ash",
      hex: p.ash,
      use: "Disabled labels; never enabled text",
      contrast: `${ratio(p.ash, p.snow)} on snow`,
    },
    {
      role: "Heavy",
      token: "charcoal",
      hex: p.charcoal,
      use: "The only large fill: the primary button",
      contrast: `Snow ${ratio(p.snow, p.charcoal)}`,
    },
    {
      role: "Accent · progress",
      token: "emerald",
      hex: p.emerald,
      use: "In-progress and resolved dots only",
      contrast: `Dot ${ratio(p.emerald, p.mist)} on mist`,
    },
    {
      role: "Accent · link",
      token: "cobalt",
      hex: p.cobalt,
      use: "Links, focus ring, active nav marker",
      contrast: `${ratio(p.cobalt, p.snow)} on snow`,
    },
    {
      role: "Error",
      token: "coral",
      hex: p.coral,
      use: "Field errors, destructive actions, urgent dot",
      contrast: `${ratio(p.coral, p.snow)} on snow`,
    },
  ] as const;

const TYPE_SCALE = [
  {
    role: "Cover",
    size: "44px",
    leading: "48px",
    weight: "600",
    className: "atlas:text-cover atlas:leading-cover",
    use: "This guide's title only; never in product",
    sample: "Atlas",
  },
  {
    role: "Display",
    size: "36px",
    leading: "44px",
    weight: "600",
    className: "atlas:text-display atlas:leading-display",
    use: "Page title on a rare full-page state",
    sample: "No access",
  },
  {
    role: "Heading",
    size: "22px",
    leading: "30px",
    weight: "600",
    className: "atlas:text-heading atlas:leading-heading",
    use: "Screen titles, ticket subject",
    sample: "Queues",
  },
  {
    role: "Subheading",
    size: "18px",
    leading: "26px",
    weight: "600",
    className: "atlas:text-heading-sm atlas:leading-heading-sm",
    use: "Sub-sections, dialog titles, empty states",
    sample: "Access denied",
  },
  {
    role: "Lead",
    size: "19px",
    leading: "30px",
    weight: "400",
    className: "atlas:text-lead atlas:leading-lead",
    use: "One opening sentence, thesis only",
    sample: "Pale daylight",
  },
  {
    role: "Body",
    size: "16px",
    leading: "26.4px (1.65)",
    weight: "400",
    className: "atlas:text-body atlas:leading-body",
    use: "Conversation, paragraphs, values",
    sample: "Export fails at 80%",
  },
  {
    role: "UI",
    size: "16px",
    leading: "24px",
    weight: "400–500",
    className: "atlas:text-body atlas:leading-body-tight",
    use: "Queue subjects, inputs, list rows",
    sample: "TCK-1042",
  },
  {
    role: "Caption",
    size: "13px",
    leading: "20px",
    weight: "400–500",
    className: "atlas:text-caption atlas:leading-caption",
    use: "Metadata, chips, table cells, buttons",
    sample: "12 minutes ago",
  },
] as const;

const SPACING = [
  { token: "space-1", px: 4, bar: "atlas:w-1", use: "Dot-to-label gap" },
  { token: "space-2", px: 8, bar: "atlas:w-2", use: "Inline icon gap" },
  { token: "space-3", px: 12, bar: "atlas:w-3", use: "Control padding" },
  {
    token: "space-4",
    px: 16,
    bar: "atlas:w-4",
    use: "Cell padding, stack gap",
  },
  { token: "space-6", px: 24, bar: "atlas:w-6", use: "Panel padding" },
  { token: "space-8", px: 32, bar: "atlas:w-8", use: "Region gap" },
  { token: "space-12", px: 48, bar: "atlas:w-12", use: "Section gap, wide" },
  { token: "space-16", px: 64, bar: "atlas:w-16", use: "Guide rhythm only" },
] as const;

const MOTION = [
  {
    name: "Hover, colour",
    duration: "150ms",
    easing: "cubic-bezier(0.2, 0, 0, 1)",
    use: "Rows, links, nav, button fills",
  },
  {
    name: "Focus, selection",
    duration: "150ms",
    easing: "cubic-bezier(0.2, 0, 0, 1)",
    use: "Border and control state changes; the ring itself is immediate",
  },
  {
    name: "Panel, notice",
    duration: "240ms",
    easing: "cubic-bezier(0.2, 0, 0, 1)",
    use: "Reserved; no entrance animation ships",
  },
  {
    name: "Spinner",
    duration: "1000ms linear",
    easing: "linear, continuous",
    use: "Only while a request is in flight",
  },
  {
    name: "Skeleton",
    duration: "2000ms",
    easing: "cubic-bezier(0.4, 0, 0.6, 1)",
    use: "First-load row placeholders",
  },
] as const;

const textPairsFor = (p: Palette) => [
  {
    pair: "Ink on snow",
    ratio: ratio(p.ink, p.snow),
    use: "Body, subjects, dialog copy",
  },
  {
    pair: "Ink on fog",
    ratio: ratio(p.ink, p.fog),
    use: "Text directly on the canvas",
  },
  {
    pair: "Ink on mist",
    ratio: ratio(p.ink, p.mist),
    use: "Internal notes, rail rows",
  },
  {
    pair: "Graphite on snow",
    ratio: ratio(p.graphite, p.snow),
    use: "Supporting copy, labels",
  },
  {
    pair: "Graphite on fog",
    ratio: ratio(p.graphite, p.fog),
    use: "Secondary copy on canvas",
  },
  {
    pair: "Graphite on mist",
    ratio: ratio(p.graphite, p.mist),
    use: "Rail values, table cells",
  },
  {
    pair: "Smoke on snow",
    ratio: ratio(p.smoke, p.snow),
    use: "Metadata, placeholders",
  },
  {
    pair: "Smoke on fog",
    ratio: ratio(p.smoke, p.fog),
    use: "Captions on the canvas",
  },
  {
    pair: "Smoke on mist",
    ratio: ratio(p.smoke, p.mist),
    use: "Table headings, rail labels",
  },
  {
    pair: "Snow on charcoal",
    ratio: ratio(p.snow, p.charcoal),
    use: "Primary button label",
  },
  {
    pair: "Snow on charcoal hover",
    ratio: ratio(p.snow, p.charcoalHover),
    use: "Primary button, hover",
  },
  {
    pair: "Snow on charcoal active",
    ratio: ratio(p.snow, p.charcoalActive),
    use: "Primary button, pressed",
  },
  {
    pair: "Cobalt on snow",
    ratio: ratio(p.cobalt, p.snow),
    use: "Links, “Clear all”, “New”",
  },
  {
    pair: "Cobalt on fog",
    ratio: ratio(p.cobalt, p.fog),
    use: "Links on the canvas",
  },
  {
    pair: "Cobalt on mist",
    ratio: ratio(p.cobalt, p.mist),
    use: "Attachment link in the rail",
  },
  {
    pair: "Coral on snow",
    ratio: ratio(p.coral, p.snow),
    use: "Field errors, danger buttons",
  },
  {
    pair: "Coral on fog",
    ratio: ratio(p.coral, p.fog),
    use: "Errors on the canvas",
  },
  {
    pair: "Coral on mist",
    ratio: ratio(p.coral, p.mist),
    use: "Errors inside an inset panel",
  },
  {
    pair: "Ink on silver",
    ratio: ratio(p.ink, p.silver),
    use: "Ghost button, pressed",
  },
  {
    pair: "Ash on snow",
    ratio: ratio(p.ash, p.snow),
    use: "Disabled label on paper",
  },
  {
    pair: "Ash on mist",
    ratio: ratio(p.ash, p.mist),
    use: "Disabled label on inset",
  },
];

const nonTextPairsFor = (p: Palette) => [
  {
    pair: "Control line on snow",
    ratio: ratio(p.line, p.snow),
    use: "Input boundary",
    verdict: "Pass",
  },
  {
    pair: "Control line on fog",
    ratio: ratio(p.line, p.fog),
    use: "Read-only field boundary",
    verdict: "Pass",
  },
  {
    pair: "Control line on mist",
    ratio: ratio(p.line, p.mist),
    use: "Boundary on inset",
    verdict: "Pass",
  },
  {
    pair: "Focus cobalt on snow",
    ratio: ratio(p.cobalt, p.snow),
    use: "2px focus ring",
    verdict: "Pass",
  },
  {
    pair: "Error coral on snow",
    ratio: ratio(p.coral, p.snow),
    use: "Invalid field boundary",
    verdict: "Pass",
  },
  {
    pair: "Focus cobalt on fog",
    ratio: ratio(p.cobalt, p.fog),
    use: "2px focus ring",
    verdict: "Pass",
  },
  {
    pair: "Focus cobalt on mist",
    ratio: ratio(p.cobalt, p.mist),
    use: "2px focus ring",
    verdict: "Pass",
  },
  {
    pair: "Emerald dot on mist",
    ratio: ratio(p.emerald, p.mist),
    use: "Progress dot in a chip; redundant",
    verdict: "Pass",
  },
  {
    pair: "Emerald dot on snow",
    ratio: ratio(p.emerald, p.snow),
    use: "Active member dot; redundant",
    verdict: "Pass",
  },
  {
    pair: "Cobalt dot on mist",
    ratio: ratio(p.cobalt, p.mist),
    use: "Open dot in a chip; redundant",
    verdict: "Pass",
  },
  {
    pair: "Cobalt dot on snow",
    ratio: ratio(p.cobalt, p.snow),
    use: "Unread dot in the queue; redundant",
    verdict: "Pass",
  },
  {
    pair: "Cobalt dot on fog",
    ratio: ratio(p.cobalt, p.fog),
    use: "Unread dot in notifications; redundant",
    verdict: "Pass",
  },
  {
    pair: "Coral dot on snow",
    ratio: ratio(p.coral, p.snow),
    use: "Urgent dot; redundant",
    verdict: "Pass",
  },
  {
    pair: "Coral dot on mist",
    ratio: ratio(p.coral, p.mist),
    use: "Urgent dot in the rail; redundant",
    verdict: "Pass",
  },
  {
    pair: "Silver hairline on snow",
    ratio: ratio(p.silver, p.snow),
    use: "Divider, never a boundary",
    verdict: "Decorative",
  },
];

const keptFor = (p: Palette) => [
  `The four-step ${p.id === "clay" ? "warm" : "cool"} neutral stack: snow ${p.snow}, fog ${p.fog}, mist ${p.mist}, silver ${p.silver}. Depth is tint, never shadow.`,
  "Sen for every role, 400/500/600/700, normal tracking at every size. No second face, no optical tracking.",
  `One heavy surface: the charcoal primary button, white label at ${ratio(p.snow, p.charcoal)}. Every other action is outline or ghost.`,
  "Pill buttons and pill tags; 12px surfaces; 6px for anything inline. Three radii, no more.",
  "1px hairlines as the only structure. The token set contains no shadow.",
  "Two accents used as punctuation at 24px and below: emerald for progress dots, cobalt for links, focus and the active-nav marker.",
  "Air as a feature: 56px queue rows, 36px controls, 24–32px panel padding. The airiest of the Tcktr directions.",
];

const translatedFor = (p: Palette) => [
  "Display 56/60 becomes 36/44 in the application; 44/48 survives only in this guide's cover. Product screens never shout.",
  "The centred 1200px marketing column becomes a 1200px content measure inside a 1440px staff shell with a 200px sidebar.",
  "17/26 body becomes 16/26.4, with 13/20 caption added for the metadata a helpdesk actually carries. 19/30 is reserved for one thesis sentence.",
  "80–100px marketing section gaps become 32–48px between app regions. Generous, but a queue still fits on a screen.",
  "12.5px fractional radii become 12px; the 13/17/21/25 spacing sequence becomes a 4px grid. The reference's fractions are a rendering artefact, not a language.",
  `Charcoal #333 becomes ${p.charcoal}; graphite #545454 becomes ${p.graphite}; smoke #767676 becomes ${p.smoke}, so metadata clears 4.5:1 on mist as well as snow.`,
  `Accents #24b26d and #2c70dd become ${p.emerald} and ${p.cobalt}. The originals cannot carry 13px text or a focus ring; the direction needs them to.`,
];

const droppedFor = () => [
  "The 56px hero headline inside product screens. A support queue is not a landing page.",
  "Wave illustrations, coral decoration, device mockups and rotated vertical side labels. None of them help an agent triage.",
  "Pure white as the dominant surface. Snow is paper; fog is the page. A white canvas makes the whole app feel like a document.",
  "The marketing navigation pattern — centred links, dropdown chevrons. Staff get a sidebar; customers get one quiet top bar.",
  "Emerald #24b26d and cobalt #2c70dd at their published lightness. Too light for 13px text, too light for a 2px focus ring.",
  "Cobalt hover on navigation links. Nav change is surface tint plus one cobalt active marker; the accent is not a hover colour.",
  "Fractional radii and the 13/17/21/25 spacing steps. They do not survive a 4px grid, a 56px row or a dense table.",
];

const dosFor = (p: Palette) => [
  "Use fog as the page and snow as paper. If two surfaces are both white, the boundary has failed.",
  "Use cobalt for focus, links and the active-nav marker — exactly three jobs, all at 24px or below.",
  "Keep chips neutral. State lives in a 6px dot, a 14px glyph and the label, in that redundancy order.",
  "Let 56px rows and 24px panel padding do the work that a shadow would do elsewhere.",
  `Use 1px silver for dividers and 1px line ${p.line} for anything a person must see and target.`,
  "Set urgent apart with a dot, a triangle and the word “Urgent”; leave low, normal and high monochrome.",
  "Give internal notes a label, a lock glyph and a mist fill before you give them a colour.",
];

const dontsFor = (p: Palette) => [
  "Do not fill a button, chip or panel with emerald, cobalt or coral. Charcoal is the only large fill.",
  "Do not use a coloured dot as the only difference between two statuses or priorities.",
  `Do not use silver as an input border. At ${ratio(p.silver, p.snow)} it is a divider, not a boundary.`,
  "Do not add a shadow, glow or blur. If a surface needs separation, move one step down the stack.",
  "Do not set letter-spacing on Sen, including for 13px captions and 44px titles.",
  "Do not use white as the page background. Snow is for the surfaces a person reads on.",
  "Do not give customers priority, assignee, internal notes or the staff sidebar. The quieter shell is the product decision.",
];

const tokenBlockFor = (p: Palette) => `.atlas-root {
  --atlas-snow: ${p.snow};
  --atlas-fog: ${p.fog};
  --atlas-mist: ${p.mist};
  --atlas-silver: ${p.silver};
  --atlas-line: ${p.line};

  --atlas-ink: ${p.ink};
  --atlas-charcoal: ${p.charcoal};
  --atlas-charcoal-hover: ${p.charcoalHover};
  --atlas-charcoal-active: ${p.charcoalActive};
  --atlas-graphite: ${p.graphite};
  --atlas-smoke: ${p.smoke};
  --atlas-ash: ${p.ash};

  --atlas-emerald: ${p.emerald};
  --atlas-cobalt: ${p.cobalt};
  --atlas-coral: ${p.coral};

  --atlas-scrim: ${p.scrim};
}

@theme inline {
  --color-snow: var(--atlas-snow);
  --color-fog: var(--atlas-fog);
  --color-mist: var(--atlas-mist);
  --color-silver: var(--atlas-silver);
  --color-line: var(--atlas-line);
  --color-ink: var(--atlas-ink);
  --color-charcoal: var(--atlas-charcoal);
  --color-charcoal-hover: var(--atlas-charcoal-hover);
  --color-charcoal-active: var(--atlas-charcoal-active);
  --color-graphite: var(--atlas-graphite);
  --color-smoke: var(--atlas-smoke);
  --color-ash: var(--atlas-ash);
  --color-emerald: var(--atlas-emerald);
  --color-cobalt: var(--atlas-cobalt);
  --color-coral: var(--atlas-coral);
  --color-scrim: var(--atlas-scrim);

  --font-sen: var(--font-atlas-sen), ui-sans-serif, system-ui, sans-serif;

  --text-caption: 13px;
  --text-body: 16px;
  --text-heading-sm: 18px;
  --text-lead: 19px;
  --text-heading: 22px;
  --text-display: 36px;
  --text-cover: 44px;

  --leading-caption: 20px;
  --leading-body: 1.65;
  --leading-body-tight: 1.5;
  --leading-heading-sm: 1.45;
  --leading-lead: 30px;
  --leading-heading: 30px;
  --leading-display: 44px;
  --leading-cover: 48px;

  --radius-inline: 6px;
  --radius-surface: 12px;
  --radius-pill: 9999px;

  --ease-atlas: cubic-bezier(0.2, 0, 0, 1);
  --default-transition-timing-function: cubic-bezier(0.2, 0, 0, 1);
}`;

/* ---------------------------------------------------------------------------
 * Page
 * ------------------------------------------------------------------------- */

export default function AtlasGuide({
  palette = "day",
}: {
  palette?: PaletteId;
}) {
  const p = PALETTES[palette];

  return (
    <>
      <a
        href="#guide-main"
        className="atlas:sr-only atlas:focus:not-sr-only atlas:fixed atlas:top-3 atlas:left-3 atlas:z-50 atlas:rounded-pill atlas:border atlas:border-line atlas:bg-snow atlas:px-4 atlas:py-2 atlas:text-caption atlas:leading-caption atlas:font-medium atlas:text-ink"
      >
        Skip to guide content
      </a>

      <div className="atlas:mx-auto atlas:max-w-[1360px] atlas:px-5 atlas:py-10 atlas:lg:px-8 atlas:lg:py-12">
        <Cover palette={p} />
        <div className="atlas:mt-12 atlas:lg:grid atlas:lg:grid-cols-[192px_minmax(0,1fr)] atlas:lg:gap-10">
          <GuideNav />
          <main id="guide-main" tabIndex={-1} className="atlas:min-w-0">
            <div className="atlas:space-y-14 atlas:lg:space-y-20">
              <Thesis palette={p} />
              <Foundations palette={p} />
              <Controls />
              <section
                id="states"
                aria-labelledby="states-title"
                className="atlas:scroll-mt-20 atlas:border-t atlas:border-silver atlas:pt-10 atlas:lg:scroll-mt-8 atlas:lg:pt-14"
              >
                <div className="atlas:flex atlas:items-baseline atlas:gap-3">
                  <span className="atlas:text-caption atlas:leading-caption atlas:tabular-nums atlas:text-smoke">
                    04
                  </span>
                  <h2
                    id="states-title"
                    className="atlas:text-heading atlas:leading-heading atlas:font-semibold atlas:text-ink"
                  >
                    State matrix
                  </h2>
                </div>
                <p className="atlas:mt-3 atlas:max-w-[66ch] atlas:text-body atlas:leading-body atlas:text-graphite">
                  Nine states, three components, side by side. Hover and focus
                  are pinned with the exact values; every live control elsewhere
                  on this page carries the real <Code>:focus-visible</Code>{" "}
                  ring. Where a state does not exist natively, the plate says
                  what is rendered instead — no state is faked.
                </p>
                <div className="atlas:mt-6">
                  <StateMatrix />
                </div>
                <p className="atlas:mt-5 atlas:max-w-[72ch] atlas:text-caption atlas:leading-caption atlas:text-smoke">
                  At 390px the matrix wraps to three columns; at 1440px it is
                  one row of nine. Nothing in the matrix scrolls horizontally.
                </p>
              </section>
              <Product />
              <Composition />
              <Customer />
              <Responsive />
              <Accessibility palette={p} />
              <DoDont palette={p} />
              <Tokens palette={p} />
            </div>
            <PageFooter />
          </main>
        </div>
      </div>
    </>
  );
}

function Cover({ palette }: { palette: Palette }) {
  return (
    <header>
      <div className="atlas:flex atlas:flex-wrap atlas:items-baseline atlas:justify-between atlas:gap-2">
        <p className="atlas:text-caption atlas:leading-caption atlas:font-medium atlas:text-smoke">
          Tcktr · Design system reference
        </p>
        <p className="atlas:text-caption atlas:leading-caption atlas:text-smoke">
          Colourway {palette.label} · December 2026
        </p>
      </div>
      <div className="atlas:mt-8 atlas:max-w-[52ch]">
        <h1 className="atlas:text-cover atlas:leading-cover atlas:font-semibold atlas:text-ink">
          Atlas
          <span aria-hidden="true" className="atlas:text-cobalt">
            .
          </span>
        </h1>
        <p className="atlas:mt-3 atlas:text-lead atlas:leading-lead atlas:text-graphite">
          {palette.thesis}
        </p>
      </div>
      <nav
        aria-label="Atlas colourways"
        className="atlas:mt-6 atlas:flex atlas:flex-wrap atlas:items-center atlas:gap-2"
      >
        <span className="atlas:text-caption atlas:leading-caption atlas:font-medium atlas:text-smoke">
          Colourway
        </span>
        {PALETTE_ORDER.map((id) => {
          const option = PALETTES[id];
          const current = id === palette.id;
          return (
            <a
              key={id}
              href={routeFor(id)}
              aria-current={current ? "page" : undefined}
              className={clsx(
                "atlas:rounded-pill atlas:border atlas:px-3 atlas:py-1 atlas:text-caption atlas:leading-caption atlas:transition-colors",
                current
                  ? "atlas:border-cobalt atlas:text-cobalt"
                  : "atlas:border-silver atlas:text-graphite atlas:hover:border-line atlas:hover:text-ink",
              )}
            >
              {option.label}
              {current ? " · current" : ""}
            </a>
          );
        })}
      </nav>
      <dl className="atlas:mt-8 atlas:grid atlas:grid-cols-2 atlas:gap-px atlas:overflow-hidden atlas:rounded-surface atlas:border atlas:border-silver atlas:bg-silver atlas:sm:grid-cols-4">
        {[
          ["4", "surface steps"],
          ["2", "punctuation accents"],
          ["0", "shadows"],
          ["1", "typeface"],
        ].map(([value, label]) => (
          <div key={label} className="atlas:bg-snow atlas:px-4 atlas:py-3">
            <dt className="atlas:text-caption atlas:leading-caption atlas:text-smoke">
              {label}
            </dt>
            <dd className="atlas:mt-1 atlas:text-heading atlas:leading-heading atlas:font-semibold atlas:tabular-nums atlas:text-ink">
              {value}
            </dd>
          </div>
        ))}
      </dl>
      <div className="atlas:mt-4 atlas:grid atlas:grid-cols-2 atlas:gap-px atlas:overflow-hidden atlas:rounded-surface atlas:border atlas:border-silver atlas:bg-silver atlas:sm:grid-cols-4">
        {surfacesFor(palette).map((surface) => (
          <div key={surface.name} className="atlas:bg-snow atlas:p-3">
            <div
              aria-hidden="true"
              className={clsx(
                "atlas:h-12 atlas:rounded-inline",
                swatchClass[surface.token],
              )}
            />
            <p className="atlas:mt-2 atlas:text-caption atlas:leading-caption atlas:font-medium atlas:text-ink">
              {surface.name}
            </p>
            <p className="atlas:text-caption atlas:leading-caption atlas:font-mono atlas:text-smoke">
              {surface.hex}
            </p>
            <p className="atlas:mt-0.5 atlas:text-caption atlas:leading-caption atlas:text-smoke">
              {surface.use}
            </p>
          </div>
        ))}
      </div>
    </header>
  );
}

/* ---------------------------------------------------------------------------
 * 01 Thesis
 * ------------------------------------------------------------------------- */

function Thesis({ palette }: { palette: Palette }) {
  const kept = keptFor(palette);
  const translated = translatedFor(palette);
  const dropped = droppedFor();

  return (
    <Section
      id="thesis"
      number="01"
      title="Thesis"
      intro={
        <>
          The reference is a whisper-quiet knowledge workspace. An application
          is louder: it carries a queue, nine states per control, and metadata
          that must stay readable at 13px. This table is the honest boundary
          between the two.
        </>
      }
    >
      <div className="atlas:mb-5">
        <p className="atlas:text-caption atlas:leading-caption atlas:font-medium atlas:text-smoke">
          Atlas · {palette.label}
        </p>
        <h3 className="atlas:mt-1 atlas:text-heading atlas:leading-heading atlas:font-semibold atlas:text-ink">
          Atlas
        </h3>
        <p className="atlas:mt-1 atlas:max-w-[54ch] atlas:text-lead atlas:leading-lead atlas:text-graphite">
          {palette.thesis}
        </p>
      </div>
      <div className="atlas:overflow-hidden atlas:rounded-surface atlas:border atlas:border-silver atlas:bg-snow">
        <div className="atlas:grid atlas:grid-cols-1 atlas:divide-y atlas:divide-silver atlas:md:grid-cols-3 atlas:md:divide-x atlas:md:divide-y-0">
          <ThesisColumn
            title="Kept"
            count={String(kept.length).padStart(2, "0")}
            items={kept}
            marker="kept"
          />
          <ThesisColumn
            title="Translated"
            count={String(translated.length).padStart(2, "0")}
            items={translated}
            marker="translated"
          />
          <ThesisColumn
            title="Dropped"
            count={String(dropped.length).padStart(2, "0")}
            items={dropped}
            marker="dropped"
          />
        </div>
      </div>
      <Prose className="atlas:mt-5">
        <p>
          What survives is the discipline, not the staging: four cool surfaces
          and one hairline instead of elevation, one typeface instead of a
          pairing, one heavy fill instead of a coloured CTA. What does not
          survive is the silence around the content — an app cannot spend 100px
          between every section, and a queue cannot render 56px of air without a
          reason. The reason is the row itself.
        </p>
      </Prose>
    </Section>
  );
}

function ThesisColumn({
  title,
  count,
  items,
  marker,
}: {
  title: string;
  count: string;
  items: string[];
  marker: "kept" | "translated" | "dropped";
}) {
  return (
    <div className="atlas:min-w-0">
      <div className="atlas:flex atlas:items-baseline atlas:justify-between atlas:gap-2 atlas:bg-mist atlas:px-5 atlas:py-3">
        <h4 className="atlas:text-body atlas:leading-body-tight atlas:font-semibold atlas:text-ink">
          {title}
        </h4>
        <span className="atlas:text-caption atlas:leading-caption atlas:tabular-nums atlas:text-smoke">
          {count}
        </span>
      </div>
      <ul className="atlas:divide-y atlas:divide-silver">
        {items.map((item, index) => (
          <li
            key={item}
            className="atlas:flex atlas:gap-3 atlas:px-5 atlas:py-3.5"
          >
            <span
              aria-hidden="true"
              className={clsx(
                "atlas:mt-2 atlas:size-1.5 atlas:shrink-0 atlas:rounded-full",
                marker === "kept" && "atlas:bg-emerald",
                marker === "translated" && "atlas:bg-cobalt",
                marker === "dropped" &&
                  "atlas:border-[1.5px] atlas:border-line atlas:bg-transparent",
              )}
            />
            <span className="atlas:min-w-0">
              <span className="atlas:text-caption atlas:leading-caption atlas:tabular-nums atlas:text-smoke">
                {String(index + 1).padStart(2, "0")}{" "}
              </span>
              <span className="atlas:text-body atlas:leading-body-tight atlas:text-ink">
                {item}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ---------------------------------------------------------------------------
 * 02 Foundations
 * ------------------------------------------------------------------------- */

function Foundations({ palette }: { palette: Palette }) {
  const p = palette;

  return (
    <Section
      id="foundations"
      number="02"
      title="Foundations"
      intro="Every value below is the value rendered on this page; the contrast column was computed from these hexes, not copied from the reference. There is no dark mode and no shadow scale."
    >
      <div className="atlas:space-y-10">
        <div>
          <Subhead note="13 roles · 2 accents · 1 error hue">Colour</Subhead>
          <TableShell caption="Colour roles, tokens, values, use and measured contrast">
            <thead>
              <tr>
                <Th>Role</Th>
                <Th className="atlas:hidden atlas:sm:table-cell">Token</Th>
                <Th>Value</Th>
                <Th className="atlas:hidden atlas:md:table-cell">
                  Where it is used
                </Th>
                <Th className="atlas:text-right">Contrast</Th>
              </tr>
            </thead>
            <tbody>
              {coloursFor(p).map((colour) => (
                <tr key={colour.role}>
                  <Td className="atlas:font-medium atlas:text-ink">
                    {colour.role}
                  </Td>
                  <Td mono className="atlas:hidden atlas:sm:table-cell">
                    --color-{colour.token}
                  </Td>
                  <Td>
                    <span className="atlas:flex atlas:items-center atlas:gap-2">
                      <Swatch token={colour.token} />
                      <span className="atlas:font-mono atlas:text-[13px]">
                        {colour.hex}
                      </span>
                    </span>
                  </Td>
                  <Td className="atlas:hidden atlas:md:table-cell atlas:text-graphite">
                    {colour.use}
                  </Td>
                  <Td className="atlas:text-right atlas:text-graphite">
                    {colour.contrast}
                  </Td>
                </tr>
              ))}
            </tbody>
          </TableShell>
          <p className="atlas:mt-3 atlas:text-caption atlas:leading-caption atlas:text-smoke">
            Hairline and control line are different jobs. The first may be
            invisible; the second must be targetable. Inputs therefore use{" "}
            <Code>line</Code>, never <Code>silver</Code>.
          </p>
        </div>

        <div>
          <Subhead note="Sen · normal tracking at every size">
            Type scale
          </Subhead>
          <TableShell caption="Type roles, size, leading, weight, tracking and specimen">
            <thead>
              <tr>
                <Th>Role</Th>
                <Th>Size</Th>
                <Th className="atlas:hidden atlas:md:table-cell">Leading</Th>
                <Th className="atlas:hidden atlas:sm:table-cell">Weight</Th>
                <Th className="atlas:hidden atlas:md:table-cell">Tracking</Th>
                <Th>Specimen</Th>
                <Th className="atlas:hidden atlas:lg:table-cell">Use</Th>
              </tr>
            </thead>
            <tbody>
              {TYPE_SCALE.map((type) => (
                <tr key={type.role}>
                  <Td className="atlas:font-medium atlas:text-ink">
                    {type.role}
                  </Td>
                  <Td className="atlas:whitespace-nowrap atlas:font-mono atlas:text-[13px]">
                    {type.size}
                  </Td>
                  <Td className="atlas:hidden atlas:whitespace-nowrap atlas:font-mono atlas:text-[13px] atlas:md:table-cell">
                    {type.leading}
                  </Td>
                  <Td className="atlas:hidden atlas:sm:table-cell">
                    {type.weight}
                  </Td>
                  <Td className="atlas:hidden atlas:md:table-cell">
                    <span className="atlas:inline-flex atlas:items-center atlas:gap-1.5">
                      <span className="atlas:h-2 atlas:w-2 atlas:rounded-pill atlas:bg-silver" />
                      0
                    </span>
                  </Td>
                  <Td>
                    <span
                      className={clsx(
                        "atlas:block atlas:max-w-[30ch] atlas:font-semibold atlas:text-ink",
                        type.className,
                      )}
                    >
                      {type.sample}
                    </span>
                  </Td>
                  <Td className="atlas:hidden atlas:lg:table-cell atlas:text-graphite">
                    {type.use}
                  </Td>
                </tr>
              ))}
            </tbody>
          </TableShell>
          <p className="atlas:mt-3 atlas:text-caption atlas:leading-caption atlas:text-smoke">
            Tracking is <Code>normal</Code> everywhere. The source forbids
            adjustments, so the guide has none — not even on the 44px cover or
            the 13px table header.
          </p>
        </div>

        <div>
          <Subhead note="4px base · 8 steps">Spacing</Subhead>
          <TableShell caption="Spacing scale and use">
            <thead>
              <tr>
                <Th className="atlas:hidden atlas:sm:table-cell">Token</Th>
                <Th>Pixels</Th>
                <Th>Scale</Th>
                <Th>Assigned to</Th>
              </tr>
            </thead>
            <tbody>
              {SPACING.map((space) => (
                <tr key={space.token}>
                  <Td mono className="atlas:hidden atlas:sm:table-cell">
                    {space.token}
                  </Td>
                  <Td className="atlas:whitespace-nowrap atlas:tabular-nums">
                    {space.px}
                  </Td>
                  <Td>
                    <span
                      aria-hidden="true"
                      className={clsx(
                        "atlas:block atlas:h-1.5 atlas:rounded-pill atlas:bg-line",
                        space.bar,
                      )}
                    />
                  </Td>
                  <Td className="atlas:text-graphite">{space.use}</Td>
                </tr>
              ))}
            </tbody>
          </TableShell>
        </div>

        <div>
          <Subhead note="Three radii, each with one job">Radius</Subhead>
          <div className="atlas:grid atlas:gap-3 atlas:sm:grid-cols-3">
            {[
              {
                value: "12px",
                className: "atlas:rounded-surface",
                name: "Surface",
                use: "Panels, dialog, rail, table container",
              },
              {
                value: "6px",
                className: "atlas:rounded-inline",
                name: "Inline",
                use: "Inputs, select, textarea, checkbox, code",
              },
              {
                value: "Pill",
                className: "atlas:rounded-pill",
                name: "Pill",
                use: "Buttons, tags, status chips, avatars",
              },
            ].map((radius) => (
              <div
                key={radius.name}
                className="atlas:rounded-surface atlas:border atlas:border-silver atlas:bg-snow atlas:p-4"
              >
                <div
                  aria-hidden="true"
                  className={clsx(
                    "atlas:h-14 atlas:border atlas:border-line atlas:bg-fog",
                    radius.className,
                  )}
                />
                <p className="atlas:mt-3 atlas:text-caption atlas:leading-caption atlas:font-medium atlas:text-ink">
                  {radius.name} · {radius.value}
                </p>
                <p className="atlas:text-caption atlas:leading-caption atlas:text-smoke">
                  {radius.use}
                </p>
              </div>
            ))}
          </div>
        </div>

        <div className="atlas:grid atlas:gap-4 atlas:lg:grid-cols-2">
          <div>
            <Subhead>Border</Subhead>
            <div className="atlas:rounded-surface atlas:border atlas:border-silver atlas:bg-snow">
              {[
                {
                  label: "Hairline · 1px silver",
                  width: "atlas:border",
                  className: "atlas:border-silver",
                  note: "Decorative only",
                },
                {
                  label: "Control · 1px line",
                  width: "atlas:border",
                  className: "atlas:border-line",
                  note: `A boundary a person can see: ${ratio(p.line, p.snow)}`,
                },
                {
                  label: "Focus · 2px cobalt",
                  width: "atlas:border-2",
                  className: "atlas:border-cobalt",
                  note: `Pinned outline; ${ratio(p.cobalt, p.snow)} on snow`,
                },
              ].map((border) => (
                <div
                  key={border.label}
                  className="atlas:flex atlas:items-center atlas:justify-between atlas:gap-3 atlas:border-b atlas:border-silver atlas:px-4 atlas:py-3 atlas:last:border-b-0"
                >
                  <span className="atlas:text-caption atlas:leading-caption atlas:text-ink">
                    {border.label}
                  </span>
                  <span
                    aria-hidden="true"
                    className={clsx(
                      "atlas:h-8 atlas:w-16 atlas:rounded-inline atlas:bg-fog",
                      border.width,
                      border.className,
                    )}
                  />
                </div>
              ))}
            </div>
            <p className="atlas:mt-2 atlas:text-caption atlas:leading-caption atlas:text-smoke">
              The focus swatch is pinned at 2px; live controls draw 2px plus a
              2px offset.
            </p>
          </div>
          <div>
            <Subhead>Elevation</Subhead>
            <div className="atlas:flex atlas:h-[168px] atlas:flex-col atlas:justify-center atlas:rounded-surface atlas:border atlas:border-silver atlas:bg-mist atlas:p-5 atlas:sm:p-6">
              <p className="atlas:text-heading-sm atlas:leading-heading-sm atlas:font-semibold atlas:text-ink">
                None.
              </p>
              <p className="atlas:mt-1 atlas:max-w-[34ch] atlas:text-body atlas:leading-body atlas:text-graphite">
                The token file contains no shadow. Depth is the surface stack:
                fog → snow → mist → hairline, in either direction.
              </p>
            </div>
            <p className="atlas:mt-2 atlas:text-caption atlas:leading-caption atlas:text-smoke">
              A dialog is a snow panel on a 45% charcoal scrim. No blur, no
              glow, no drop shadow.
            </p>
          </div>
        </div>

        <div>
          <Subhead note="Lucide only · stroke 1.5">Iconography</Subhead>
          <div className="atlas:rounded-surface atlas:border atlas:border-silver atlas:bg-snow atlas:p-5 atlas:sm:p-6">
            <div className="atlas:flex atlas:flex-wrap atlas:items-end atlas:gap-6">
              {[
                { icon: Search, size: 14, label: "14" },
                { icon: Bell, size: 16, label: "16" },
                { icon: Paperclip, size: 18, label: "18" },
                { icon: Lock, size: 20, label: "20" },
                { icon: ArrowUp, size: 14, label: "14" },
                { icon: CircleCheck, size: 16, label: "16" },
              ].map((item, index) => {
                const Icon = item.icon;
                return (
                  <div key={`${item.label}-${index}`}>
                    <Icon
                      aria-hidden="true"
                      strokeWidth={1.5}
                      size={item.size}
                      className="atlas:text-graphite"
                    />
                    <p className="atlas:mt-2 atlas:text-caption atlas:leading-caption atlas:tabular-nums atlas:text-smoke">
                      {item.label}px
                    </p>
                  </div>
                );
              })}
            </div>
            <p className="atlas:mt-5 atlas:text-caption atlas:leading-caption atlas:text-graphite">
              Sizes: 14 inside chips and metadata, 16 in controls and nav, 18 in
              row actions, 20 in empty-state tiles. Nothing larger than 20;
              colour is inherited from the text, except the status dot. The
              checkbox tick is the one stroke-weight exception: 2.5 at 12px, so
              it survives the 16px box.
            </p>
          </div>
        </div>

        <div>
          <Subhead note="No entrance animation">Motion</Subhead>
          <TableShell caption="Motion durations, easing and use">
            <thead>
              <tr>
                <Th>Interaction</Th>
                <Th>Duration</Th>
                <Th className="atlas:hidden atlas:sm:table-cell">Easing</Th>
                <Th className="atlas:hidden atlas:md:table-cell">Used for</Th>
              </tr>
            </thead>
            <tbody>
              {MOTION.map((motion) => (
                <tr key={motion.name}>
                  <Td className="atlas:font-medium atlas:text-ink">
                    {motion.name}
                  </Td>
                  <Td className="atlas:whitespace-nowrap atlas:font-mono atlas:text-[13px]">
                    {motion.duration}
                  </Td>
                  <Td className="atlas:hidden atlas:sm:table-cell atlas:font-mono atlas:text-[13px] atlas:text-graphite">
                    {motion.easing}
                  </Td>
                  <Td className="atlas:hidden atlas:md:table-cell atlas:text-graphite">
                    {motion.use}
                  </Td>
                </tr>
              ))}
            </tbody>
          </TableShell>
          <p className="atlas:mt-3 atlas:max-w-[72ch] atlas:text-caption atlas:leading-caption atlas:text-smoke">
            Reduced motion: durations collapse to 0.01ms, iteration count to 1,
            and no transform or entrance animation ships. The spinner becomes a
            static ring; the skeleton becomes a static band. Focus, status and
            error states never depend on motion.
          </p>
        </div>
      </div>
    </Section>
  );
}

/* ---------------------------------------------------------------------------
 * 03 Controls
 * ------------------------------------------------------------------------- */

function Controls() {
  return (
    <Section
      id="controls"
      number="03"
      title="Controls"
      intro="Every control is 36px high except the small button at 28px and the icon button at 36px. Inputs use 16px values so mobile Safari does not zoom. Focus is cobalt, 2px, 2px offset, on every one."
    >
      <div className="atlas:space-y-10">
        <div>
          <Subhead note="4 variants × 3 sizes + icon">Button</Subhead>
          <div className="atlas:rounded-surface atlas:border atlas:border-silver atlas:bg-snow atlas:p-4 atlas:sm:p-5">
            {[
              {
                label: "Primary",
                variant: "primary" as const,
                text: "Send reply",
              },
              {
                label: "Secondary",
                variant: "secondary" as const,
                text: "Change status",
              },
              { label: "Ghost", variant: "ghost" as const, text: "Cancel" },
              {
                label: "Danger",
                variant: "danger" as const,
                text: "Suspend member",
              },
            ].map((row) => (
              <div
                key={row.label}
                className="atlas:flex atlas:flex-wrap atlas:items-center atlas:gap-x-4 atlas:gap-y-2 atlas:border-b atlas:border-silver atlas:py-3 atlas:first:pt-0 atlas:last:border-b-0 atlas:last:pb-0"
              >
                <span className="atlas:w-24 atlas:text-caption atlas:leading-caption atlas:text-smoke">
                  {row.label}
                </span>
                <Button variant={row.variant} size="sm">
                  {row.text}
                </Button>
                <Button variant={row.variant} size="md">
                  {row.text}
                </Button>
                <Button variant={row.variant} size="lg">
                  {row.text}
                </Button>
                <Button variant={row.variant} size="md" disabled>
                  Disabled
                </Button>
                {row.variant === "primary" ? (
                  <Button size="md" loading>
                    Sending
                  </Button>
                ) : null}
              </div>
            ))}
            <div className="atlas:mt-4 atlas:flex atlas:flex-wrap atlas:items-center atlas:gap-3 atlas:border-t atlas:border-silver atlas:pt-4">
              <IconButton label="Search">
                <Search
                  aria-hidden="true"
                  strokeWidth={1.5}
                  className="atlas:size-4"
                />
              </IconButton>
              <IconButton label="Attach a file">
                <Paperclip
                  aria-hidden="true"
                  strokeWidth={1.5}
                  className="atlas:size-4"
                />
              </IconButton>
              <Button variant="ghost" size="sm">
                Ghost with icon
                <ArrowUp
                  aria-hidden="true"
                  strokeWidth={1.5}
                  className="atlas:size-3.5"
                />
              </Button>
              <span className="atlas:text-caption atlas:leading-caption atlas:text-smoke">
                Icon buttons are always labelled.
              </span>
            </div>
          </div>
        </div>

        <div>
          <Subhead note="16px values · 36px high">Fields</Subhead>
          <div className="atlas:grid atlas:gap-4 atlas:lg:grid-cols-2">
            <div className="atlas:rounded-surface atlas:border atlas:border-silver atlas:bg-snow atlas:p-5 atlas:sm:p-6">
              <div className="atlas:space-y-4">
                <Field
                  id="atlas-name"
                  label="Assignee"
                  hint="4 eligible staff"
                  required
                >
                  <Input id="atlas-name" defaultValue="Priya Nair" />
                </Field>
                <Field
                  id="atlas-email"
                  label="Invite by email"
                  error="Add a complete email address."
                  required
                >
                  <Input
                    id="atlas-email"
                    defaultValue="nadia@northwindsupply"
                    invalid
                    aria-describedby="atlas-email-error"
                  />
                </Field>
                <Field id="atlas-status" label="Status">
                  <Select id="atlas-status" defaultValue="in_progress">
                    <option value="open">Open</option>
                    <option value="in_progress">In progress</option>
                    <option value="waiting_for_customer">
                      Waiting for customer
                    </option>
                    <option value="resolved">Resolved</option>
                    <option value="closed">Closed</option>
                  </Select>
                </Field>
                <Field id="atlas-note" label="Internal note" hint="Staff only">
                  <Textarea
                    id="atlas-note"
                    placeholder="Add context for the team…"
                  />
                </Field>
              </div>
            </div>
            <div className="atlas:rounded-surface atlas:border atlas:border-silver atlas:bg-snow atlas:p-5 atlas:sm:p-6">
              <p className="atlas:text-caption atlas:leading-caption atlas:font-medium atlas:text-ink">
                Checkbox
              </p>
              <div className="atlas:mt-3 atlas:space-y-3">
                <Checkbox
                  id="atlas-check-1"
                  label="Email me when a ticket is assigned"
                  defaultChecked
                />
                <Checkbox
                  id="atlas-check-2"
                  label="Include internal notes in the digest"
                />
                <Checkbox
                  id="atlas-check-3"
                  label="Send a copy to the requester"
                  disabled
                />
              </div>
              <Separator className="atlas:my-4" />
              <div className="atlas:space-y-3">
                <Field id="atlas-readonly" label="Ticket">
                  <Input id="atlas-readonly" defaultValue="TCK-1042" readOnly />
                </Field>
                <Field id="atlas-disabled" label="Organisation">
                  <Input
                    id="atlas-disabled"
                    defaultValue="Northwind Supply"
                    disabled
                  />
                </Field>
              </div>
              <Separator className="atlas:my-4" />
              <div className="atlas:flex atlas:flex-wrap atlas:items-center atlas:gap-2">
                <Chip>Status: Open</Chip>
                <Chip removable>Priority: Urgent</Chip>
                <Chip
                  icon={
                    <Lock
                      aria-hidden="true"
                      strokeWidth={1.5}
                      className="atlas:size-3"
                    />
                  }
                >
                  Staff only
                </Chip>
              </div>
              <p className="atlas:mt-3 atlas:text-caption atlas:leading-caption atlas:text-smoke">
                A chip is a pill with a hairline. The remove control is a real
                16px button with its own focus ring.
              </p>
            </div>
          </div>
        </div>

        <div>
          <Subhead note="No images · initials only">
            Avatar, separator, skeleton, spinner
          </Subhead>
          <div className="atlas:grid atlas:gap-4 atlas:sm:grid-cols-2 atlas:lg:grid-cols-4">
            <Specimen label="Avatar · 24 / 32 / 40">
              <div className="atlas:flex atlas:items-center atlas:gap-3">
                <Avatar initials="MO" size="sm" />
                <Avatar initials="PN" size="md" />
                <Avatar initials="EF" size="lg" />
              </div>
              <p className="atlas:mt-3 atlas:text-caption atlas:leading-caption atlas:text-smoke">
                Mist fill, graphite initials. A name always sits beside it.
              </p>
            </Specimen>
            <Specimen label="Separator">
              <p className="atlas:text-caption atlas:leading-caption atlas:text-graphite">
                Above the rule
              </p>
              <Separator className="atlas:my-2" />
              <p className="atlas:text-caption atlas:leading-caption atlas:text-graphite">
                Below the rule
              </p>
              <p className="atlas:mt-3 atlas:text-caption atlas:leading-caption atlas:text-smoke">
                1px silver. Never used as an input boundary.
              </p>
            </Specimen>
            <Specimen label="Skeleton">
              <div className="atlas:space-y-2">
                <Skeleton className="atlas:h-3 atlas:w-24" />
                <Skeleton className="atlas:h-4 atlas:w-full" />
                <Skeleton className="atlas:h-4 atlas:w-2/3" />
              </div>
              <p className="atlas:mt-3 atlas:text-caption atlas:leading-caption atlas:text-smoke">
                Mist bands at the exact height of the content they replace.
              </p>
            </Specimen>
            <Specimen label="Spinner">
              <Spinner label="Loading tickets" />
              <div className="atlas:mt-3">
                <Button size="sm" loading>
                  Sending
                </Button>
              </div>
              <p className="atlas:mt-3 atlas:text-caption atlas:leading-caption atlas:text-smoke">
                Ring on charcoal; label remains visible.
              </p>
            </Specimen>
          </div>
        </div>

        <div className="atlas:rounded-surface atlas:border atlas:border-silver atlas:bg-mist atlas:p-5 atlas:sm:p-6">
          <p className="atlas:text-caption atlas:leading-caption atlas:font-medium atlas:text-ink">
            Keyboard affordance
          </p>
          <p className="atlas:mt-1 atlas:flex atlas:flex-wrap atlas:items-center atlas:gap-2 atlas:text-body atlas:leading-body atlas:text-graphite">
            Send a reply with <Kbd>⌘</Kbd> <Kbd>↵</Kbd>. Escape closes a dialog.
            Tab never skips the composer toolbar.
          </p>
        </div>
      </div>
    </Section>
  );
}

/* ---------------------------------------------------------------------------
 * 05 Product components
 * ------------------------------------------------------------------------- */

function Product() {
  return (
    <Section
      id="product"
      number="05"
      title="Product components"
      intro="The fixture, rendered as the product would render it. Status and priority are exhaustive records, so a missing key would fail the build; the proof below shows the chip still reads with the dot removed and with all colour dropped."
    >
      <div className="atlas:space-y-10">
        <div>
          <Subhead note="Dot · glyph · label">Status and priority</Subhead>
          <StatusProof />
          <div className="atlas:mt-4 atlas:grid atlas:gap-4 atlas:lg:grid-cols-2">
            <PriorityProof />
            <div className="atlas:rounded-surface atlas:border atlas:border-silver atlas:bg-snow atlas:p-5 atlas:sm:p-6">
              <p className="atlas:text-caption atlas:leading-caption atlas:font-medium atlas:text-ink">
                Rules
              </p>
              <ul className="atlas:mt-3 atlas:space-y-2 atlas:text-body atlas:leading-body-tight atlas:text-graphite">
                <li>
                  The chip is always neutral: mist fill, silver hairline, ink
                  text.
                </li>
                <li>
                  The dot is 6px, filled or a 1.5px ring. It is decorative and
                  always paired with a glyph and a label.
                </li>
                <li>
                  Only urgent carries a coloured dot; low, normal and high rely
                  on the arrow glyph and the word.
                </li>
                <li>No status or priority ever becomes a tinted surface.</li>
              </ul>
            </div>
          </div>
        </div>

        <div>
          <Subhead note="URL-held state · inline toolbar">Filter bar</Subhead>
          <FilterBar />
        </div>

        <div>
          <Subhead note="56px rows · two lines below 640px">
            Queue table
          </Subhead>
          <QueueTable
            rows={tickets.slice(0, 5)}
            caption="Queue table, first five of fourteen tickets"
            anchorPrefix="product"
          />
          <div className="atlas:mt-3">
            <Pagination
              from={1}
              to={5}
              total={tickets.length}
              totalPages={3}
              label="Queue pages, product sample"
            />
          </div>
        </div>

        <div>
          <Subhead note="Identity and status header">Ticket header</Subhead>
          <div className="atlas:rounded-surface atlas:border atlas:border-silver atlas:bg-snow atlas:p-5 atlas:sm:p-6">
            <TicketHeader ticket={tickets[0]} />
          </div>
        </div>

        <div>
          <Subhead note="Public and internal in one stream">
            Message and internal note
          </Subhead>
          <div className="atlas:divide-y atlas:divide-silver atlas:overflow-hidden atlas:rounded-surface atlas:border atlas:border-silver atlas:bg-snow">
            <Message message={conversation[0]} />
            <InternalNote message={conversation[3]} />
          </div>
          <p className="atlas:mt-2 atlas:text-caption atlas:leading-caption atlas:text-smoke">
            The note is distinguished by three things before colour: the word
            “Internal note”, the lock glyph and the mist fill.
          </p>
        </div>

        <div>
          <Subhead note="Public reply and internal mode">Composer</Subhead>
          <div className="atlas:grid atlas:gap-4 atlas:lg:grid-cols-2">
            <Composer id="composer-public-sample" />
            <Composer mode="internal" id="composer-internal-sample" />
          </div>
        </div>

        <div>
          <Subhead note="280px · beside the conversation">Context rail</Subhead>
          <div className="atlas:max-w-[320px]">
            <ContextRail
              ticket={tickets[0]}
              label="Ticket context, product sample"
            />
          </div>
        </div>

        <div>
          <Subhead note="Role · status · action">Members</Subhead>
          <Panel className="atlas:overflow-hidden">
            <ul className="atlas:divide-y atlas:divide-silver">
              {[
                "mem-maya",
                "mem-daniel",
                "mem-priya",
                "mem-tom",
                "mem-ruth",
              ].map((id) => (
                <MemberRow key={id} memberId={id} />
              ))}
            </ul>
          </Panel>
          <p className="atlas:mt-2 atlas:text-caption atlas:leading-caption atlas:text-smoke">
            The owner row is protected by a label, not by a disabled control
            with no reason. Suspended is a hollow dot and a word.
          </p>
        </div>

        <div>
          <Subhead note="Pending · expired · resend">Invitations</Subhead>
          <Panel className="atlas:overflow-hidden">
            <ul className="atlas:divide-y atlas:divide-silver">
              {invitations.map((invitation) => (
                <InvitationRow
                  key={invitation.id}
                  invitationId={invitation.id}
                />
              ))}
            </ul>
          </Panel>
        </div>

        <div>
          <Subhead note="Chronological · actor, action, target, time">
            Audit
          </Subhead>
          <Panel className="atlas:overflow-hidden">
            <ul className="atlas:divide-y atlas:divide-silver">
              {auditEvents.map((event) => (
                <AuditRow key={event.id} eventId={event.id} />
              ))}
            </ul>
          </Panel>
        </div>

        <div>
          <Subhead note="Panel · dialog">
            Notifications and destructiveness
          </Subhead>
          <div className="atlas:grid atlas:gap-4 atlas:xl:grid-cols-2">
            <NotificationPanel />
            <ConfirmDialog />
          </div>
          <p className="atlas:mt-2 atlas:text-caption atlas:leading-caption atlas:text-smoke">
            The dialog states what stops working and what remains. In the
            product it traps focus, closes on Escape and returns focus to the
            trigger.
          </p>
        </div>

        <div>
          <Subhead note="Four causes, four exits">Empty states</Subhead>
          <div className="atlas:grid atlas:gap-4 atlas:sm:grid-cols-2">
            {(
              [
                "nothing-yet",
                "no-matches",
                "filtered-to-nothing",
                "permission-denied",
              ] as EmptyStateId[]
            ).map((id) => (
              <EmptyState key={id} id={id} />
            ))}
          </div>
        </div>

        <div>
          <Subhead note="P-23 · role boundary inside an organisation">
            Access denied
          </Subhead>
          <AccessDenied />
          <p className="atlas:mt-2 atlas:text-caption atlas:leading-caption atlas:text-smoke">
            This is not the same as not-found. The person belongs here; the role
            does not reach this screen. The copy names the role and the safe
            destination.
          </p>
        </div>
      </div>
    </Section>
  );
}

/* ---------------------------------------------------------------------------
 * 06 Composition
 * ------------------------------------------------------------------------- */

function Composition() {
  return (
    <Section
      id="composition"
      number="06"
      title="Composition"
      intro="App scale, not landing-page scale: a 200px sidebar, a wide content measure, 56px rows, and a ticket detail that gives the conversation the width and the rail 280px."
    >
      <div className="atlas:space-y-8">
        <figure>
          <figcaption className="atlas:mb-3">
            <span className="atlas:block atlas:text-body atlas:leading-body-tight atlas:font-semibold atlas:text-ink">
              Staff shell · queue
            </span>
            <span className="atlas:mt-0.5 atlas:block atlas:text-caption atlas:leading-caption atlas:text-smoke">
              Sidebar 200px · header 56px · filter bar · 56px rows · pagination
            </span>
          </figcaption>
          <StaffQueueComposition />
        </figure>

        <figure>
          <figcaption className="atlas:mb-3">
            <span className="atlas:block atlas:text-body atlas:leading-body-tight atlas:font-semibold atlas:text-ink">
              Staff shell · ticket detail
            </span>
            <span className="atlas:mt-0.5 atlas:block atlas:text-caption atlas:leading-caption atlas:text-smoke">
              Header · conversation with one internal note · composer · 280px
              context rail
            </span>
          </figcaption>
          <StaffTicketComposition />
        </figure>

        <div className="atlas:grid atlas:gap-4 atlas:sm:grid-cols-2 atlas:lg:grid-cols-4">
          {[
            [
              "Rail",
              "280px",
              "Status, priority, assignee, requester, attachment, activity.",
            ],
            [
              "Conversation",
              "1fr",
              "Public and internal in one chronological stream, split by hairlines.",
            ],
            [
              "Composer",
              "inline",
              "Stays under the last message; never covers it.",
            ],
            [
              "Header",
              "56px",
              "Organisation, section, bell with unread count, identity.",
            ],
          ].map(([name, value, note]) => (
            <div
              key={name}
              className="atlas:rounded-surface atlas:border atlas:border-silver atlas:bg-snow atlas:p-4"
            >
              <p className="atlas:text-caption atlas:leading-caption atlas:text-smoke">
                {name}
              </p>
              <p className="atlas:mt-1 atlas:text-heading-sm atlas:leading-heading-sm atlas:font-semibold atlas:text-ink">
                {value}
              </p>
              <p className="atlas:mt-1 atlas:text-caption atlas:leading-caption atlas:text-graphite">
                {note}
              </p>
            </div>
          ))}
        </div>
      </div>
    </Section>
  );
}

/* ---------------------------------------------------------------------------
 * 07 Customer shell
 * ------------------------------------------------------------------------- */

function Customer() {
  return (
    <Section
      id="customer"
      number="07"
      title="Customer shell"
      intro="A different shell, not a smaller one. One top bar, one 840px column, no sidebar, no priority, no assignee, no internal notes and no suggestion that other customers exist. Elena sees five of the fourteen fixture tickets because five are hers."
    >
      <div className="atlas:space-y-8">
        <figure>
          <figcaption className="atlas:mb-3">
            <span className="atlas:block atlas:text-body atlas:leading-body-tight atlas:font-semibold atlas:text-ink">
              Your requests
            </span>
            <span className="atlas:mt-0.5 atlas:block atlas:text-caption atlas:leading-caption atlas:text-smoke">
              Single quiet column · status and last activity only
            </span>
          </figcaption>
          <CustomerListComposition />
        </figure>

        <figure>
          <figcaption className="atlas:mb-3">
            <span className="atlas:block atlas:text-body atlas:leading-body-tight atlas:font-semibold atlas:text-ink">
              Request detail
            </span>
            <span className="atlas:mt-0.5 atlas:block atlas:text-caption atlas:leading-caption atlas:text-smoke">
              Public conversation only · reply composer · no context rail
            </span>
          </figcaption>
          <CustomerTicketComposition />
        </figure>

        <div className="atlas:rounded-surface atlas:border atlas:border-silver atlas:bg-mist atlas:p-5 atlas:sm:p-6">
          <p className="atlas:text-caption atlas:leading-caption atlas:font-medium atlas:text-ink">
            What is deliberately absent
          </p>
          <p className="atlas:mt-1 atlas:max-w-[72ch] atlas:text-body atlas:leading-body atlas:text-graphite">
            Priority, assignee, internal notes, the member list, the audit log
            and the staff sidebar. Daniel&apos;s internal note exists in the
            fixture and is filtered out here; the customer view is not a CSS
            hiding trick.
          </p>
        </div>
      </div>
    </Section>
  );
}

/* ---------------------------------------------------------------------------
 * 08 Responsive
 * ------------------------------------------------------------------------- */

function Responsive() {
  return (
    <Section
      id="responsive"
      number="08"
      title="Responsive"
      intro="Three widths, three honest behaviours. The queue responds to the width of its own panel, not the window, so the same table behaves inside the staff shell and at full width. Columns leave the table; the row grows a second line instead."
    >
      <div className="atlas:grid atlas:gap-4 atlas:lg:grid-cols-3">
        {[
          {
            width: "1440",
            title: "Staff shell",
            items: [
              "200px sidebar; the queue panel is wide enough for all five columns.",
              "All five queue columns visible: ticket, status, priority, assignee, updated.",
              "Ticket detail: conversation 1fr + 280px rail, both below the shell header.",
              "Filter bar is one inline row; chips take a second line.",
            ],
          },
          {
            width: "1024",
            title: "Tablet",
            items: [
              "Sidebar remains, content measure narrows; the rail drops below the conversation.",
              "Queue panel < 768px: assignee and updated move into the row’s second line.",
              "Queue keeps 56px rows; the composer is full width.",
              "Dialog remains 420px, centred; no full-screen takeover.",
            ],
          },
          {
            width: "390",
            title: "Phone",
            items: [
              "Sidebar becomes a drawer; the header keeps queue title, bell and avatar.",
              "Queue panel < 448px: only the ticket cell; status, priority, assignee and time stack below the subject.",
              "Filters become a sheet; the trigger is a 32px outlined pill.",
              "The rail becomes a summary above the thread; the composer stays inline.",
            ],
          },
        ].map((breakpoint) => (
          <div
            key={breakpoint.width}
            className="atlas:rounded-surface atlas:border atlas:border-silver atlas:bg-snow atlas:p-5 atlas:sm:p-6"
          >
            <p className="atlas:text-caption atlas:leading-caption atlas:font-mono atlas:text-smoke">
              {breakpoint.width}px
            </p>
            <h3 className="atlas:mt-1 atlas:text-heading-sm atlas:leading-heading-sm atlas:font-semibold atlas:text-ink">
              {breakpoint.title}
            </h3>
            <ul className="atlas:mt-3 atlas:space-y-2">
              {breakpoint.items.map((item) => (
                <li
                  key={item}
                  className="atlas:flex atlas:gap-2.5 atlas:text-caption atlas:leading-caption atlas:text-graphite"
                >
                  <span
                    aria-hidden="true"
                    className="atlas:mt-2 atlas:size-1 atlas:shrink-0 atlas:rounded-full atlas:bg-line"
                  />
                  {item}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <div className="atlas:mt-8">
        <Subhead note="Rendered at 390px wide · stacked rows">
          Narrow composition
        </Subhead>
        <NarrowQueueComposition />
        <p className="atlas:mx-auto atlas:mt-2 atlas:max-w-[390px] atlas:text-caption atlas:leading-caption atlas:text-smoke">
          The frame is 390px at most, so it shrinks inside a narrower viewport.
          The page itself never scrolls horizontally.
        </p>
      </div>
    </Section>
  );
}

/* ---------------------------------------------------------------------------
 * 09 Accessibility contract
 * ------------------------------------------------------------------------- */

function Accessibility({ palette }: { palette: Palette }) {
  const p = palette;
  const textPairs = textPairsFor(p);
  const nonTextPairs = nonTextPairsFor(p);

  return (
    <Section
      id="accessibility"
      number="09"
      title="Accessibility contract"
      intro="Numbers are gates, not aspirations. Every value below is computed from this page's tokens and every state above is rendered with it."
    >
      <div className="atlas:space-y-10">
        <div>
          <Subhead note="WCAG 2.2 AA, plus two internal floors">Gates</Subhead>
          <TableShell caption="Accessibility gates and how they are held">
            <thead>
              <tr>
                <Th>Dimension</Th>
                <Th>Gate</Th>
                <Th className="atlas:hidden atlas:md:table-cell">
                  How it is held
                </Th>
              </tr>
            </thead>
            <tbody>
              {[
                [
                  "Body text",
                  "≥ 4.5:1",
                  `Lowest live pair is smoke on mist at ${ratio(p.smoke, p.mist)}.`,
                ],
                [
                  "Large text",
                  "≥ 3:1",
                  `Only 36px and 44px; ink on fog is ${ratio(p.ink, p.fog)}.`,
                ],
                [
                  "Non-text UI",
                  "≥ 3:1",
                  `Control line ${ratio(p.line, p.mist)} on mist; focus ring ${ratio(p.cobalt, p.mist)} on mist.`,
                ],
                [
                  "Focus indicator",
                  "2px + 3:1",
                  `2px cobalt, 2px offset, ${ratio(p.cobalt, p.snow)} on snow, never removed.`,
                ],
                [
                  "Hit target",
                  "≥ 24 × 24",
                  "Smallest real target is 28px; icon buttons are 36px.",
                ],
                [
                  "Text resize",
                  "200%",
                  "No fixed-height text containers; controls grow.",
                ],
                [
                  "Reflow",
                  "320px",
                  "Columns drop, rows stack, no page-level horizontal scroll.",
                ],
                [
                  "Disabled text",
                  "≥ 3:1",
                  `Ash on mist is ${ratio(p.ash, p.mist)}; disabled is still legible.`,
                ],
                [
                  "Colour independence",
                  "100%",
                  "Status and priority carry glyph + label; dots are decorative.",
                ],
              ].map(([dimension, gate, how]) => (
                <tr key={dimension}>
                  <Td className="atlas:font-medium atlas:text-ink">
                    {dimension}
                  </Td>
                  <Td className="atlas:whitespace-nowrap atlas:tabular-nums">
                    {gate}
                  </Td>
                  <Td className="atlas:hidden atlas:md:table-cell atlas:text-graphite">
                    {how}
                  </Td>
                </tr>
              ))}
            </tbody>
          </TableShell>
        </div>

        <div className="atlas:grid atlas:gap-4 atlas:lg:grid-cols-2">
          <div>
            <Subhead>Focus order and return</Subhead>
            <ol className="atlas:rounded-surface atlas:border atlas:border-silver atlas:bg-snow">
              {[
                "Skip link, then the guide navigation.",
                "Primary content in document order; queue rows are native links, never arrow-key widgets.",
                "Filters, then the active filter chips and their remove buttons, in visual order.",
                "Conversation, then composer toolbar, then send.",
                "Dialogs trap focus, close on Escape and return focus to the control that opened them.",
                "After a destructive confirmation, focus moves to the affected row; if the row is gone, to the region heading.",
              ].map((item, index) => (
                <li
                  key={item}
                  className="atlas:flex atlas:gap-3 atlas:border-b atlas:border-silver atlas:px-4 atlas:py-3 atlas:last:border-b-0"
                >
                  <span className="atlas:text-caption atlas:leading-caption atlas:tabular-nums atlas:text-smoke">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span className="atlas:text-caption atlas:leading-caption atlas:text-graphite">
                    {item}
                  </span>
                </li>
              ))}
            </ol>
          </div>
          <div>
            <Subhead>Live regions and announcements</Subhead>
            <div className="atlas:rounded-surface atlas:border atlas:border-silver atlas:bg-snow atlas:p-5 atlas:sm:p-6">
              <div className="atlas:px-4 atlas:py-3">
                <p className="atlas:text-caption atlas:leading-caption atlas:font-medium atlas:text-ink">
                  Polite · result counts
                </p>
                <p className="atlas:mt-1 atlas:text-body atlas:leading-body atlas:text-graphite">
                  “12 tickets match.” Announced after an async filter, never on
                  every keystroke.
                </p>
              </div>
              <Separator />
              <div className="atlas:px-4 atlas:py-3">
                <p className="atlas:text-caption atlas:leading-caption atlas:font-medium atlas:text-ink">
                  Polite · new message
                </p>
                <p className="atlas:mt-1 atlas:text-body atlas:leading-body atlas:text-graphite">
                  After send, focus moves to the new message and the region
                  announces “Reply sent. Status is waiting for customer.”
                </p>
              </div>
              <Separator />
              <div className="atlas:px-4 atlas:py-3">
                <p className="atlas:text-caption atlas:leading-caption atlas:font-medium atlas:text-ink">
                  Never
                </p>
                <p className="atlas:mt-1 atlas:text-body atlas:leading-body atlas:text-graphite">
                  A live notification arrival never steals focus. A validation
                  summary receives focus only after a failed submit.
                </p>
              </div>
            </div>
            <p className="atlas:mt-3 atlas:text-caption atlas:leading-caption atlas:text-smoke">
              The bell&apos;s accessible name includes the unread count:
              “Notifications, 2 unread”. Timestamps show relative text and the
              absolute value on focus or in the accessible name.
            </p>
          </div>
        </div>

        <div>
          <Subhead note="Every text pair on this page">Text contrast</Subhead>
          <TableShell caption="Measured contrast for every text and background pair">
            <thead>
              <tr>
                <Th>Pair</Th>
                <Th className="atlas:text-right">Ratio</Th>
                <Th className="atlas:hidden atlas:sm:table-cell">Used for</Th>
                <Th className="atlas:text-right">Verdict</Th>
              </tr>
            </thead>
            <tbody>
              {textPairs.map((pair) => (
                <tr key={pair.pair}>
                  <Td className="atlas:font-medium atlas:text-ink">
                    {pair.pair}
                  </Td>
                  <Td className="atlas:whitespace-nowrap atlas:text-right atlas:tabular-nums">
                    {pair.ratio}
                  </Td>
                  <Td className="atlas:hidden atlas:sm:table-cell atlas:text-graphite">
                    {pair.use}
                  </Td>
                  <Td className="atlas:text-right atlas:text-graphite">
                    {Number.parseFloat(pair.ratio) >= 4.5 ? "Pass" : "Disabled"}
                  </Td>
                </tr>
              ))}
            </tbody>
          </TableShell>
          <p className="atlas:mt-3 atlas:text-caption atlas:leading-caption atlas:text-smoke">
            The only pair under 4.5:1 is ash on mist at {ratio(p.ash, p.mist)},
            used exclusively for disabled labels, which WCAG exempts. We still
            hold it above 3:1.
          </p>
        </div>

        <div>
          <Subhead note="Boundaries, focus and dots">Non-text contrast</Subhead>
          <TableShell caption="Measured non-text contrast">
            <thead>
              <tr>
                <Th>Pair</Th>
                <Th className="atlas:text-right">Ratio</Th>
                <Th className="atlas:hidden atlas:sm:table-cell">Used for</Th>
                <Th className="atlas:text-right">Verdict</Th>
              </tr>
            </thead>
            <tbody>
              {nonTextPairs.map((pair) => (
                <tr key={pair.pair}>
                  <Td className="atlas:font-medium atlas:text-ink">
                    {pair.pair}
                  </Td>
                  <Td className="atlas:whitespace-nowrap atlas:text-right atlas:tabular-nums">
                    {pair.ratio}
                  </Td>
                  <Td className="atlas:hidden atlas:sm:table-cell atlas:text-graphite">
                    {pair.use}
                  </Td>
                  <Td className="atlas:text-right atlas:text-graphite">
                    {pair.verdict}
                  </Td>
                </tr>
              ))}
            </tbody>
          </TableShell>
        </div>

        <div className="atlas:rounded-surface atlas:border atlas:border-silver atlas:bg-mist atlas:p-5 atlas:sm:p-6">
          <p className="atlas:text-caption atlas:leading-caption atlas:font-medium atlas:text-ink">
            Status is never colour-only
          </p>
          <p className="atlas:mt-1 atlas:max-w-[76ch] atlas:text-body atlas:leading-body atlas:text-graphite">
            The dot is <Code>aria-hidden</Code>. The glyph is{" "}
            <Code>aria-hidden</Code>. The text label carries the state. The
            proof in §05 removes the dot and drops saturation; the chips still
            read “In progress”, “Waiting for customer” and “Resolved”. Priority
            works the same way: urgent is a triangle, the word “Urgent” and a
            coral dot, in that order.
          </p>
        </div>
      </div>
    </Section>
  );
}

/* ---------------------------------------------------------------------------
 * 10 Do / Don't
 * ------------------------------------------------------------------------- */

function DoDont({ palette }: { palette: Palette }) {
  const dos = dosFor(palette);
  const donts = dontsFor(palette);

  return (
    <Section
      id="do-dont"
      number="10"
      title="Do / Don't"
      intro="Specific to atlas. Each item names a token or a component; none of them would be true of every design system."
    >
      <div className="atlas:grid atlas:gap-4 atlas:lg:grid-cols-2">
        <div className="atlas:overflow-hidden atlas:rounded-surface atlas:border atlas:border-silver atlas:bg-snow">
          <div className="atlas:flex atlas:items-center atlas:gap-2 atlas:border-b atlas:border-silver atlas:bg-mist atlas:px-5 atlas:py-3">
            <CircleCheck
              aria-hidden="true"
              strokeWidth={1.5}
              className="atlas:size-4 atlas:text-graphite"
            />
            <h3 className="atlas:text-body atlas:leading-body-tight atlas:font-semibold atlas:text-ink">
              Do
            </h3>
          </div>
          <ul className="atlas:divide-y atlas:divide-silver">
            {dos.map((item, index) => (
              <li
                key={item}
                className="atlas:flex atlas:gap-3 atlas:px-5 atlas:py-3"
              >
                <span className="atlas:text-caption atlas:leading-caption atlas:tabular-nums atlas:text-smoke">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span className="atlas:text-body atlas:leading-body-tight atlas:text-ink">
                  {item}
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className="atlas:overflow-hidden atlas:rounded-surface atlas:border atlas:border-silver atlas:bg-snow">
          <div className="atlas:flex atlas:items-center atlas:gap-2 atlas:border-b atlas:border-silver atlas:bg-mist atlas:px-5 atlas:py-3">
            <span
              aria-hidden="true"
              className="atlas:inline-flex atlas:size-4 atlas:items-center atlas:justify-center atlas:rounded-full atlas:border atlas:border-line atlas:text-caption atlas:leading-caption atlas:text-graphite"
            >
              ×
            </span>
            <h3 className="atlas:text-body atlas:leading-body-tight atlas:font-semibold atlas:text-ink">
              Don&apos;t
            </h3>
          </div>
          <ul className="atlas:divide-y atlas:divide-silver">
            {donts.map((item, index) => (
              <li
                key={item}
                className="atlas:flex atlas:gap-3 atlas:px-5 atlas:py-3"
              >
                <span className="atlas:text-caption atlas:leading-caption atlas:tabular-nums atlas:text-smoke">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span className="atlas:text-body atlas:leading-body-tight atlas:text-ink">
                  {item}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Section>
  );
}

/* ---------------------------------------------------------------------------
 * 11 Token reference
 * ------------------------------------------------------------------------- */

function Tokens({ palette }: { palette: Palette }) {
  return (
    <Section
      id="tokens"
      number="11"
      title="Token reference"
      intro="The complete token set, ready to paste. The atlas-* variables are scoped to the route wrapper so three colourways can coexist; the @theme block is what turns them into prefixed utilities."
    >
      <div className="atlas:overflow-hidden atlas:rounded-surface atlas:border atlas:border-silver atlas:bg-snow">
        <div className="atlas:flex atlas:flex-wrap atlas:items-center atlas:justify-between atlas:gap-2 atlas:border-b atlas:border-silver atlas:bg-mist atlas:px-4 atlas:py-2.5">
          <span className="atlas:text-caption atlas:leading-caption atlas:font-medium atlas:text-ink">
            atlas · theme.css
          </span>
          <span className="atlas:text-caption atlas:leading-caption atlas:text-smoke">
            prefix(atlas) · 16 colours · 3 radii · 7 type sizes
          </span>
        </div>
        <pre className="atlas-scroll-thin atlas:overflow-x-auto atlas:p-4 atlas:font-mono atlas:text-caption atlas:leading-body atlas:text-ink">
          <code className="atlas:whitespace-pre-wrap atlas:break-words">
            {tokenBlockFor(palette)}
          </code>
        </pre>
      </div>
      <div className="atlas:mt-4 atlas:grid atlas:gap-4 atlas:md:grid-cols-2">
        <div className="atlas:rounded-surface atlas:border atlas:border-silver atlas:bg-fog atlas:p-4">
          <p className="atlas:text-caption atlas:leading-caption atlas:font-medium atlas:text-ink">
            What is not in the file
          </p>
          <p className="atlas:mt-1 atlas:text-caption atlas:leading-caption atlas:text-graphite">
            No shadow, no gradient, no letter-spacing token, no chromatic
            surface fill, no dark-mode block. Their absence is the direction.
          </p>
        </div>
        <div className="atlas:rounded-surface atlas:border atlas:border-silver atlas:bg-fog atlas:p-4">
          <p className="atlas:text-caption atlas:leading-caption atlas:font-medium atlas:text-ink">
            If this becomes DESIGN.md
          </p>
          <p className="atlas:mt-1 atlas:text-caption atlas:leading-caption atlas:text-graphite">
            Front matter carries the 16 colours, 3 radii, type roles, motion
            durations and the contrast table. The prose above becomes the
            rationale; the table in §01 becomes the boundary against the
            reference.
          </p>
        </div>
      </div>
    </Section>
  );
}

function PageFooter() {
  return (
    <footer className="atlas:mt-14 atlas:flex atlas:flex-wrap atlas:items-baseline atlas:justify-between atlas:gap-2 atlas:border-t atlas:border-silver atlas:pt-6">
      <p className="atlas:text-caption atlas:leading-caption atlas:text-smoke">
        Atlas · {organisation.name} · {tickets.length} fixture tickets ·{" "}
        {STATUSES.length} statuses · {PRIORITIES.length} priorities
      </p>
      <p className="atlas:text-caption atlas:leading-caption atlas:text-smoke">
        Sen · fog canvas · no shadows · no letter-spacing
      </p>
    </footer>
  );
}
