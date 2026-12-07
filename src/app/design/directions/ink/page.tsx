import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowLeft,
  Bell,
  Check,
  ChevronLeft,
  CircleDashed,
  CircleDotDashed,
  Clock,
  Filter,
  Inbox,
  Lock,
  Plus,
  Search,
  ShieldAlert,
  X,
} from "lucide-react";

import {
  STATUSES,
  conversation,
  guideSections,
  invitations,
  members,
  tickets,
} from "../_shared/content";
import {
  AccessDenied,
  AuditList,
  ConfirmDialog,
  EmptyState,
  InvitationList,
  MemberList,
  NotificationPanel,
} from "./_components/records";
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
} from "./_components/ui";
import {
  Composer,
  ContextRail,
  Conversation,
  FilterBar,
  InternalNote,
  MessageCard,
  Pagination,
  QueueRow,
  QueueTable,
  TicketHeader,
} from "./_components/product";
import {
  Callout,
  DataTable,
  Section,
  Specimen,
  SpecimenGrid,
  Subsection,
} from "./_components/section";
import {
  CustomerShell,
  CustomerTicketDetail,
  NarrowStaff,
  StaffShell,
  StaffTicketDetail,
} from "./_components/shells";
import { StateMatrix } from "./_components/state-matrix";
import {
  PriorityIndicator,
  PriorityLegend,
  StatusBadge,
  StatusLegend,
} from "./_components/status";

export const metadata: Metadata = {
  title: "ink — an editorial control room | Tcktr",
  description:
    "A design-system reference for ink: white canvas, ink type, hairline rules and a density built for a support queue.",
};

/* ---------------------------------- Data ---------------------------------- */

const thesisRows = [
  {
    kept: "Surface · Paper-white canvas, ink type, no card fill. The page is the surface.",
    translated:
      "Surface · The reference's Mist card becomes white. Wash #f4f4f2 appears only under a pointer or a pressed control, never as a band.",
    dropped:
      "Surface · Grey section bands and tinted panels. Every separation is now a 1px rule or space.",
  },
  {
    kept: "Structure · 1px hairlines carry the grid; edges are crisp and flat.",
    translated:
      "Structure · 8px nav, 12px input and 16px card radii become 6px controls and 10px panels. At a 32px control, 16px reads soft and wastes an edge.",
    dropped:
      "Structure · Floating cards and decorative containers. A panel is a border, not a surface.",
  },
  {
    kept: "Type voice · Hierarchy from weight, not size or colour; Inter throughout.",
    translated:
      "Type voice · 64–80px/700 marketing display becomes 32/40px/700; 16px body becomes 14/21; 12px metadata; 11px uppercase micro labels at +0.08em.",
    dropped:
      "Type voice · The 80px hero and 0.90 leading. A queue cannot afford a display voice larger than its content.",
  },
  {
    kept: "Colour · A near-monochrome palette; ink is the interface.",
    translated:
      "Colour · One fill: the primary action and the active nav item. Urgent priority may fill. Everything else is ink, paper or a hairline.",
    dropped:
      "Colour · Electric blue gradient, signal green, brand marks, coloured links and coloured destructive actions. There is no hue to lose.",
  },
  {
    kept: "State · Weight contrast and 1px borders are the vocabulary.",
    translated:
      "Status (new) · Five statuses become bordered chips with a distinct glyph and a weight tier: open, in progress and waiting at 600; resolved and closed at 500 with muted text.",
    dropped:
      "Status · The reference has no status system. Colour-coded pills are unavailable; a status is always text + glyph + border.",
  },
  {
    kept: "Signal · Typography can carry rank without decoration.",
    translated:
      "Priority (new) · Stacked chevrons: one low, two normal, three high, three on a filled ink surface for urgent. Weight rises with rank.",
    dropped:
      "Priority · Coloured priority dots. Urgent is the only filled chip in a queue, and it is still labelled.",
  },
  {
    kept: "Rhythm · Generous space between groups; a tight rhythm inside a row.",
    translated:
      "Density · An 8px base and 64–80px section gaps become a 4px base, 40px queue rows, 32px controls and 16px panel padding. Section gaps stay 64.",
    dropped:
      "Density · Landing-page breathing room inside lists, and 32px padding on every card.",
  },
  {
    kept: "Elevation · Flat controls and panels; hierarchy from edges.",
    translated:
      "Elevation · Dialogs and popovers get a 1px ink border plus one low shadow. This is an addition, not a faithful reading of the source.",
    dropped:
      "Elevation · Shadows on cards, buttons, rows and inputs. The only shadow is --ink-shadow-panel.",
  },
  {
    kept: "Brand · Product as the interface; no illustration.",
    translated:
      "Motion and assets · 120ms hover/press, 180ms focus/expand, 240ms dialog; reduced motion collapses them. Lucide at 1.5px replaces the mascot and logos.",
    dropped:
      "Motion and assets · Hero entrance animation, mascot, product screenshots and partner logos. No source-brand asset is reproduced.",
  },
];

const colourRoles = [
  {
    role: "Paper",
    token: "--ink-color-paper",
    value: "#ffffff",
    use: "Canvas, panels, inputs and every resting surface",
    contrast: "Base surface; 18.09:1 under Ink, 6.12:1 under Muted",
    swatch: "ink:bg-paper",
  },
  {
    role: "Wash",
    token: "--ink-color-wash",
    value: "#f4f4f2",
    use: "Hover and pressed only; never a band or a card fill",
    contrast: "16.43:1 with Ink; 5.56:1 with Muted",
    swatch: "ink:bg-wash",
  },
  {
    role: "Ink",
    token: "--ink-color-ink",
    value: "#151619",
    use: "Primary text, primary fill, active nav, focus outline",
    contrast: "18.09:1 on Paper",
    swatch: "ink:bg-ink",
  },
  {
    role: "Ink secondary",
    token: "--ink-color-ink-2",
    value: "#3c3f45",
    use: "Body copy, secondary labels, inactive navigation",
    contrast: "10.56:1 on Paper",
    swatch: "ink:bg-ink-2",
  },
  {
    role: "Muted",
    token: "--ink-color-muted",
    value: "#5e626a",
    use: "Metadata, placeholders, timestamps, inactive glyphs",
    contrast: "6.12:1 on Paper; 5.56:1 on Wash",
    swatch: "ink:bg-muted",
  },
  {
    role: "Faint",
    token: "--ink-color-faint",
    value: "#8b9098",
    use: "Disabled text only; never body or metadata",
    contrast: "3.21:1 on Paper — disabled only, exempt",
    swatch: "ink:bg-faint",
  },
  {
    role: "Line",
    token: "--ink-color-line",
    value: "#d9dbdf",
    use: "Row separators and panel edges; decorative",
    contrast: "1.39:1 — never a control boundary",
    swatch: "ink:bg-line",
  },
  {
    role: "Line soft",
    token: "--ink-color-line-soft",
    value: "#e9eaec",
    use: "Disabled borders and skeleton fills; decorative",
    contrast: "1.20:1 — low-stakes only",
    swatch: "ink:bg-line-soft",
  },
  {
    role: "Control",
    token: "--ink-color-control",
    value: "#858a93",
    use: "Input, select and outline-button boundary",
    contrast: "3.47:1 on Paper; 3.15:1 on Wash — passes 3:1",
    swatch: "ink:bg-control",
  },
  {
    role: "Ink hover",
    token: "--ink-color-ink-hover",
    value: "#000000",
    use: "Primary action under the pointer",
    contrast: "21.00:1 with Paper",
    swatch: "ink:bg-ink-hover",
  },
  {
    role: "Ink active",
    token: "--ink-color-ink-active",
    value: "#2a2c31",
    use: "Primary action while pressed",
    contrast: "13.97:1 with Paper",
    swatch: "ink:bg-ink-active",
  },
];

const typeRows = [
  {
    role: "Display",
    size: "32px",
    weight: "700",
    leading: "40px",
    tracking: "-0.02em",
    use: "Page name, guide open, customer list title",
  },
  {
    role: "Section",
    size: "24px",
    weight: "600",
    leading: "29px",
    tracking: "-0.02em",
    use: "Guide chapter and page-section headings",
  },
  {
    role: "Title",
    size: "20px",
    weight: "600",
    leading: "28px",
    tracking: "-0.01em",
    use: "Ticket subject, panel titles",
  },
  {
    role: "Subhead",
    size: "16px",
    weight: "600",
    leading: "24px",
    tracking: "-0.005em",
    use: "Subsection headings and record headings",
  },
  {
    role: "Lede",
    size: "16px",
    weight: "400",
    leading: "24px",
    tracking: "-0.005em",
    use: "Section introductions and one-sentence theses",
  },
  {
    role: "Body",
    size: "14px",
    weight: "400 · 500 · 600",
    leading: "21px",
    tracking: "0",
    use: "Conversation, table subjects, form values, author names",
  },
  {
    role: "Small",
    size: "12px",
    weight: "400",
    leading: "18px",
    tracking: "0",
    use: "Metadata, timestamps, helper text",
  },
  {
    role: "Nano",
    size: "10px",
    weight: "500 · 600",
    leading: "13px",
    tracking: "0.02em",
    use: "Dense keys, counters, state indices, role tags",
  },
  {
    role: "Micro",
    size: "11px",
    weight: "600",
    leading: "14px",
    tracking: "+0.08em",
    use: "Uppercase column heads, rail labels, eyebrows",
  },
  {
    role: "Control",
    size: "14px",
    weight: "500",
    leading: "20px",
    tracking: "0",
    use: "Button and input labels",
  },
  {
    role: "Numeric",
    size: "12px",
    weight: "500",
    leading: "18px",
    tracking: "0",
    use: "Keys, counts and pagination; tabular figures",
  },
];

const spacingRows = [
  { step: "0.5", value: "2px", use: "Hairline inset", width: "ink:w-0.5" },
  { step: "1", value: "4px", use: "Row gap", width: "ink:w-1" },
  {
    step: "1.5",
    value: "6px",
    use: "Control internal gap",
    width: "ink:w-1.5",
  },
  { step: "2", value: "8px", use: "Cell padding", width: "ink:w-2" },
  { step: "3", value: "12px", use: "Tight panel padding", width: "ink:w-3" },
  { step: "4", value: "16px", use: "Panel padding", width: "ink:w-4" },
  { step: "5", value: "20px", use: "Guide sub-gap", width: "ink:w-5" },
  { step: "6", value: "24px", use: "Queue gutter", width: "ink:w-6" },
  {
    step: "8",
    value: "32px",
    use: "Control height, inner section",
    width: "ink:w-8",
  },
  { step: "10", value: "40px", use: "Queue row height", width: "ink:w-10" },
  { step: "12", value: "48px", use: "Shell header height", width: "ink:w-12" },
  { step: "16", value: "64px", use: "Section rhythm", width: "ink:w-16" },
];

const radiusRows = [
  {
    token: "--ink-radius-rule",
    value: "0px",
    use: "Table rows, rules, the edge of a document",
    swatch: "ink:rounded-none",
  },
  {
    token: "--ink-radius-check",
    value: "4px",
    use: "Checkbox, numeric key, small inset",
    swatch: "ink:rounded-[4px]",
  },
  {
    token: "--ink-radius-control",
    value: "6px",
    use: "Buttons, inputs, selects, textareas, monogram",
    swatch: "ink:rounded-control",
  },
  {
    token: "--ink-radius-panel",
    value: "10px",
    use: "Panels, dialogs, notification popover, shells",
    swatch: "ink:rounded-panel",
  },
  {
    token: "--ink-radius-tag",
    value: "999px",
    use: "Chips, status badges, avatars, counters",
    swatch: "ink:rounded-tag",
  },
];

const borderRows = [
  {
    role: "Hairline",
    value: "1px · #d9dbdf",
    use: "Row separators, panel edges, table rules",
    contrast: "1.39:1 — decorative, not a boundary",
  },
  {
    role: "Control",
    value: "1px · #858a93",
    use: "Inputs, selects, outline buttons",
    contrast: "3.47:1 on Paper · 3.15:1 on Wash",
  },
  {
    role: "Strong",
    value: "2px · #151619",
    use: "Invalid field, danger action, focus outline",
    contrast: "18.09:1 on Paper",
  },
  {
    role: "Dashed",
    value: "1px · #858a93",
    use: "Internal note and read-only value; shape, not colour",
    contrast: "3.47:1 on Paper",
  },
];

const elevationRows = [
  {
    level: "Flat",
    token: "none",
    value: "0",
    use: "Rows, buttons, inputs, cards, shells — everything",
  },
  {
    level: "Panel",
    token: "--ink-shadow-panel",
    value: "0 18px 44px -20px rgb(21 22 25 / 0.28)",
    use: "Dialogs and popovers only; always with a 1px ink border",
  },
];

const motionRows = [
  {
    role: "Hover",
    duration: "120ms",
    easing: "cubic-bezier(0.2, 0, 0, 1)",
    use: "Border, background and text colour on controls and rows",
  },
  {
    role: "Press",
    duration: "120ms",
    easing: "cubic-bezier(0.2, 0, 0, 1)",
    use: "The same colour change plus a 1px downward shift",
  },
  {
    role: "Focus",
    duration: "0ms",
    easing: "none",
    use: "The outline appears immediately; it is never faded in",
  },
  {
    role: "Panel",
    duration: "240ms",
    easing: "cubic-bezier(0.2, 0, 0, 1) in · cubic-bezier(0.4, 0, 1, 1) out",
    use: "Dialog and popover entry and exit; specified, not animated in this static guide",
  },
  {
    role: "Skeleton",
    duration: "1600ms",
    easing: "cubic-bezier(0.4, 0, 0.6, 1)",
    use: "Opacity pulse on placeholders; stops under reduced motion",
  },
];

const accessGates = [
  {
    gate: "Body text",
    threshold: "≥ 4.5:1",
    note: "All 11–14px copy, metadata and placeholders",
  },
  {
    gate: "Large text",
    threshold: "≥ 3:1",
    note: "32px display; no text relies on the exemption otherwise",
  },
  {
    gate: "Non-text",
    threshold: "≥ 3:1",
    note: "Control boundaries, glyphs, focus rings",
  },
  {
    gate: "Focus indicator",
    threshold: "2px ink, 2px offset",
    note: "18.09:1 on paper · 16.43:1 on wash",
  },
  {
    gate: "Target size",
    threshold: "≥ 24 × 24px",
    note: "WCAG 2.2 AA minimum; controls are 32px high",
  },
  {
    gate: "Reflow",
    threshold: "320px, 200% zoom",
    note: "No loss of content or function",
  },
  {
    gate: "Status and priority",
    threshold: "text + glyph + weight",
    note: "Never colour, never shape alone",
  },
  {
    gate: "Motion",
    threshold: "prefers-reduced-motion",
    note: "0.01ms transitions, no transforms, static spinner",
  },
];

const focusOrder = [
  "Skip link → guide heading → contents → section headings",
  "Staff: org switcher → six nav items → header search → notifications → account",
  "Staff queue: page search → three filter buttons → filter chips → row links in DOM order → pagination",
  "Ticket: back → subject actions → message attachments → composer → send → context rail controls",
  "Customer: org → Your requests → New request → notifications → account → request links → composer",
  "Dialogs: first focusable → trap → Escape closes → focus returns to the trigger",
];

const liveRegions = [
  {
    event: "Filter result",
    announcement:
      "“14 tickets match.” Polite; never reads the whole list again.",
  },
  {
    event: "New message",
    announcement:
      "“New reply from Priya Nair, 10:21.” Polite; focus moves to the message.",
  },
  {
    event: "Status change",
    announcement:
      "“Status changed to resolved.” Polite; focus moves to the status badge.",
  },
  {
    event: "Notification",
    announcement: "“2 unread notifications.” Polite; never steals focus.",
  },
  {
    event: "Field error",
    announcement:
      "Error summary at the top of the form, focus moves to it; each error links to its field.",
  },
  {
    event: "Loading",
    announcement:
      "“Loading tickets.” Once, politely; skeleton rows stay aria-hidden.",
  },
];

const contrastRows = [
  {
    pair: "Ink on Paper",
    ratio: "18.09:1",
    use: "Body, headings, table text, labels",
  },
  {
    pair: "Ink secondary on Paper",
    ratio: "10.56:1",
    use: "Body copy, rail values",
  },
  {
    pair: "Muted on Paper",
    ratio: "6.12:1",
    use: "Metadata, placeholders, timestamps",
  },
  { pair: "Ink on Wash", ratio: "16.43:1", use: "Hovered row text" },
  {
    pair: "Ink secondary on Wash",
    ratio: "9.59:1",
    use: "Hovered secondary text",
  },
  { pair: "Muted on Wash", ratio: "5.56:1", use: "Hovered metadata" },
  {
    pair: "Paper on Ink",
    ratio: "18.09:1",
    use: "Primary button, active nav, urgent chip",
  },
  { pair: "Paper on Ink hover", ratio: "21.00:1", use: "Primary button hover" },
  {
    pair: "Paper on Ink active",
    ratio: "13.97:1",
    use: "Primary button pressed",
  },
  {
    pair: "Faint on Paper",
    ratio: "3.21:1",
    use: "Disabled text only; 1.4.3 exempts disabled controls",
  },
  {
    pair: "Faint on Wash",
    ratio: "2.92:1",
    use: "Disabled checkbox tick; decorative and disabled",
  },
  {
    pair: "Focus Ink on Paper",
    ratio: "18.09:1",
    use: "2px outline, non-text 1.4.11",
  },
  {
    pair: "Control #858a93 on Paper",
    ratio: "3.47:1",
    use: "Input boundary, non-text",
  },
  {
    pair: "Control #858a93 on Wash",
    ratio: "3.15:1",
    use: "Outline control on hover",
  },
  {
    pair: "Line #d9dbdf on Paper",
    ratio: "1.39:1",
    use: "Decorative separator; not a control or focus indicator",
  },
  {
    pair: "Line soft #e9eaec on Paper",
    ratio: "1.20:1",
    use: "Skeleton fill only; never carries text",
  },
];

const dos = [
  {
    title: "Let weight do the work",
    body: "Set a 20px subject at 600 beside 12px metadata at 400. If two things compete, change weight before size or colour.",
  },
  {
    title: "Draw the boundary, not the box",
    body: "Use a 1px hairline for separation and a 1px control edge for affordance. A card is a border plus padding.",
  },
  {
    title: "Keep one dark surface per view",
    body: "The primary action, or the active nav item, not both competing. Urgent priority is the only other fill.",
  },
  {
    title: "Spend words on state",
    body: "Write “Waiting for you” for customers and “Waiting for customer” for staff. A status chip without its label is decoration.",
  },
  {
    title: "Use tabular figures",
    body: "Ticket keys, counts, timestamps and pagination stay on the grid when they use tabular numerals.",
  },
  {
    title: "Leave the rail quiet",
    body: "Context rail labels are 11px micro; values are 14px. The rail is reference, not a second conversation.",
  },
  {
    title: "Make refusal a screen",
    body: "Access denied explains the role boundary and offers the allowed destination. It is never a blank page.",
  },
];

const donts = [
  {
    title: "Don't add a status colour",
    body: "No red, amber, green or blue pills. The system has no hue; adding one for a single status breaks the greyscale proof.",
  },
  {
    title: "Don't shadow a card",
    body: "Rows, panels and inputs stay flat. The only shadow belongs to a dialog or popover, and it comes with a 1px ink border.",
  },
  {
    title: "Don't use 16px radii",
    body: "At 32px control height, a 16px radius reads as a capsule. Controls are 6px; panels 10px; tags 999px.",
  },
  {
    title: "Don't set a 16px body for the queue",
    body: "Density is the point. Body is 14/21; 16/24 is for a section introduction, not a row.",
  },
  {
    title: "Don't tint a selected row",
    body: "Selection is a 2px left ink rule plus weight. A wash alone is a hover, not a selection.",
  },
  {
    title: "Don't hide status behind an icon",
    body: "Every status chip carries its text label. The glyph is a second channel, never the only one.",
  },
  {
    title: "Don't let a table set the page width",
    body: "Below lg the queue is a two-line list. No horizontal scroll at 390, and no shrunken six-column table.",
  },
];

const tokenCss = `@theme {
  /* Colour — one channel, paper to ink */
  --color-paper: #ffffff;
  --color-wash: #f4f4f2;
  --color-ink: #151619;
  --color-ink-2: #3c3f45;
  --color-ink-hover: #000000;
  --color-ink-active: #2a2c31;
  --color-muted: #5e626a;
  --color-faint: #8b9098;
  --color-line: #d9dbdf;
  --color-line-soft: #e9eaec;
  --color-control: #858a93;

  /* Type — Inter, 400–700, loaded in layout.tsx */
  --text-display: 2rem;
  --text-display--line-height: 1.25;
  --text-display--letter-spacing: -0.02em;
  --text-title: 1.25rem;
  --text-title--line-height: 1.4;
  --text-title--letter-spacing: -0.01em;
  --text-lede: 1rem;
  --text-lede--line-height: 1.5;
  --text-lede--letter-spacing: -0.005em;
  --text-body: 0.875rem;
  --text-body--line-height: 1.5;
  --text-small: 0.75rem;
  --text-small--line-height: 1.5;
  --text-micro: 0.6875rem;
  --text-micro--line-height: 1.27;
  --text-micro--letter-spacing: 0.08em;
  --tracking-display: -0.02em;
  --tracking-title: -0.01em;
  --tracking-micro: 0.08em;

  /* Spacing */
  --spacing: 0.25rem;

  /* Geometry */
  --radius-rule: 0px;
  --radius-check: 0.25rem;
  --radius-control: 0.375rem;
  --radius-panel: 0.625rem;
  --radius-tag: 999px;

  /* The one shadow */
  --shadow-panel: 0 18px 44px -20px rgb(21 22 25 / 0.28);

  /* Motion */
  --duration-quick: 120ms;
  --duration-panel: 240ms;
  --duration-skeleton: 1600ms;
  --ease-ink: cubic-bezier(0.2, 0, 0, 1);
  --ease-exit: cubic-bezier(0.4, 0, 1, 1);
  --ease-skeleton: cubic-bezier(0.4, 0, 0.6, 1);
}`;

/* -------------------------------- Utilities ------------------------------- */

function ChapterNav() {
  return (
    <nav
      aria-label="Guide sections"
      className="ink:flex ink:flex-col ink:gap-0.5"
    >
      {guideSections.map((section, index) => (
        <a
          key={section.id}
          href={`#${section.id}`}
          className="ink:group ink:flex ink:items-baseline ink:gap-2 ink:rounded-[3px] ink:py-1 ink:text-small ink:text-muted ink:hover:text-ink"
        >
          <span className="ink-num ink:w-4 ink:text-[0.625rem] ink:text-muted ink:group-hover:text-ink">
            {String(index + 1).padStart(2, "0")}
          </span>
          <span className="ink:group-hover:font-medium">{section.title}</span>
        </a>
      ))}
    </nav>
  );
}

function Swatch({ className, label }: { className: string; label: string }) {
  return (
    <span
      aria-hidden="true"
      title={label}
      className={`ink:inline-block ink:size-4 ink:shrink-0 ink:rounded-[3px] ink:border ink:border-line ${className}`}
    />
  );
}

/* ---------------------------------- Page ---------------------------------- */

export default function InkGuidePage() {
  return (
    <div className="ink:min-h-screen ink:bg-paper">
      <header className="ink:border-b ink:border-line">
        <div className="ink:mx-auto ink:flex ink:max-w-[1320px] ink:flex-wrap ink:items-center ink:justify-between ink:gap-2 ink:px-4 ink:py-3 ink:sm:px-6 ink:xl:px-8">
          <Link
            href="/design/directions"
            className="ink:inline-flex ink:items-center ink:gap-1.5 ink:rounded-[3px] ink:text-small ink:font-medium ink:text-ink-2 ink:underline ink:decoration-control ink:underline-offset-4 ink:hover:text-ink ink:hover:decoration-ink"
          >
            <ArrowLeft className="ink:size-3.5" aria-hidden="true" />
            Design directions
          </Link>
          <span className="ink-micro ink:text-muted">
            Tcktr · direction 01 / 03
          </span>
        </div>
      </header>

      <div className="ink:mx-auto ink:max-w-[1320px] ink:px-4 ink:sm:px-6 ink:xl:px-8">
        <div className="ink:xl:grid ink:xl:grid-cols-[190px_minmax(0,1fr)] ink:xl:gap-10">
          <aside className="ink:hidden ink:xl:block">
            <div className="ink:sticky ink:top-6 ink:border-l ink:border-line ink:pl-3">
              <p className="ink-micro ink:mb-2 ink:text-muted">Contents</p>
              <ChapterNav />
              <div className="ink:mt-4 ink:border-t ink:border-line ink:pt-3">
                <p className="ink:text-[0.625rem] ink:leading-4 ink:text-muted">
                  Reference: Hellotime, frozen on disk. No source asset is
                  reproduced.
                </p>
              </div>
            </div>
          </aside>

          <main id="guide" className="ink:min-w-0 ink:pb-16">
            <details className="ink:my-6 ink:rounded-panel ink:border ink:border-line ink:p-3 ink:xl:hidden">
              <summary className="ink:cursor-pointer ink:text-small ink:font-medium">
                Contents · 11 sections
              </summary>
              <div className="ink:mt-3 ink:border-t ink:border-line ink:pt-3">
                <ChapterNav />
              </div>
            </details>

            {/* 01 — Thesis */}
            <section
              id="thesis"
              aria-labelledby="thesis-title"
              className="ink:flex ink:flex-col ink:gap-8 ink:py-8 ink:xl:pt-10"
            >
              <div className="ink:flex ink:flex-col ink:gap-4">
                <div className="ink:flex ink:items-baseline ink:gap-3">
                  <span className="ink-micro ink:text-muted">01</span>
                  <span className="ink-micro ink:text-muted">Thesis</span>
                </div>
                <div className="ink:flex ink:flex-col ink:gap-4">
                  <h1 id="thesis-title" className="ink-display ink:text-ink">
                    ink
                  </h1>
                  <p className="ink:max-w-[62ch] ink-lede ink:text-ink-2">
                    Ink on paper: a near-monochrome editorial control room where
                    hierarchy comes from type weight, 1px rules and density —
                    and the only filled surface is the primary action.
                  </p>
                </div>
                <p className="ink:max-w-[66ch] ink:text-body ink:text-muted">
                  Built from the Hellotime reference: white canvas, near-black
                  grotesque, flat surfaces and hairline borders. This is the
                  densest of the three directions and the least forgiving of a
                  decorative impulse. The table below is the honest account of
                  what survives contact with a queue.
                </p>
                <dl className="ink:grid ink:grid-cols-2 ink:gap-3 ink:border-t ink:border-line ink:pt-4 ink:sm:grid-cols-4">
                  {[
                    ["Reference", "Hellotime, frozen"],
                    ["Canvas", "Paper #ffffff"],
                    ["Type", "Inter, 400–700"],
                    ["Density", "40px rows / 32px controls"],
                  ].map(([term, value]) => (
                    <div key={term} className="ink:flex ink:flex-col ink:gap-1">
                      <dt className="ink-micro ink:text-muted">{term}</dt>
                      <dd className="ink:text-small ink:text-ink">{value}</dd>
                    </div>
                  ))}
                </dl>
              </div>

              <div>
                <div className="ink:hidden ink:md:block ink:overflow-hidden ink:rounded-panel ink:border ink:border-line">
                  <table className="ink:w-full ink:table-fixed ink:border-collapse ink:text-left">
                    <caption className="ink:sr-only">
                      What ink kept, translated and dropped from the Hellotime
                      reference.
                    </caption>
                    <thead>
                      <tr className="ink:border-b ink:border-line">
                        <th
                          scope="col"
                          className="ink:w-1/3 ink:px-4 ink:py-2.5 ink:text-[0.6875rem] ink:font-semibold ink:tracking-[0.08em] ink:text-ink ink:uppercase"
                        >
                          Kept
                        </th>
                        <th
                          scope="col"
                          className="ink:w-1/3 ink:px-4 ink:py-2.5 ink:text-[0.6875rem] ink:font-semibold ink:tracking-[0.08em] ink:text-ink ink:uppercase"
                        >
                          Translated
                        </th>
                        <th
                          scope="col"
                          className="ink:w-1/3 ink:px-4 ink:py-2.5 ink:text-[0.6875rem] ink:font-semibold ink:tracking-[0.08em] ink:text-ink ink:uppercase"
                        >
                          Dropped
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {thesisRows.map((row, index) => (
                        <tr
                          key={index}
                          className="ink:border-b ink:border-line ink:align-top ink:last:border-0"
                        >
                          <td className="ink:px-4 ink:py-4 ink:text-body ink:text-ink-2">
                            {row.kept}
                          </td>
                          <td className="ink:px-4 ink:py-4 ink:text-body ink:font-medium ink:text-ink">
                            {row.translated}
                          </td>
                          <td className="ink:px-4 ink:py-4 ink:text-body ink:text-muted">
                            {row.dropped}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="ink:flex ink:flex-col ink:gap-3 ink:md:hidden">
                  {thesisRows.map((row, index) => (
                    <div
                      key={index}
                      className="ink:flex ink:flex-col ink:gap-3 ink:rounded-panel ink:border ink:border-line ink:p-4"
                    >
                      <div>
                        <p className="ink-micro ink:mb-1 ink:text-muted">
                          Kept
                        </p>
                        <p className="ink:text-body ink:text-ink-2">
                          {row.kept}
                        </p>
                      </div>
                      <div>
                        <p className="ink-micro ink:mb-1 ink:text-muted">
                          Translated
                        </p>
                        <p className="ink:text-body ink:font-medium ink:text-ink">
                          {row.translated}
                        </p>
                      </div>
                      <div>
                        <p className="ink-micro ink:mb-1 ink:text-muted">
                          Dropped
                        </p>
                        <p className="ink:text-body ink:text-muted">
                          {row.dropped}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <Callout title="The conflict the source does not solve">
                <p>
                  Hellotime forbids colour for status and state. Tcktr has five
                  statuses and four priorities. The answer is not to smuggle
                  colour back in through a tint; it is to give the monochrome
                  vocabulary more channels: a glyph, a label and a weight tier.
                </p>
              </Callout>

              <div className="ink:rounded-panel ink:border ink:border-ink">
                <div className="ink:grid ink:grid-cols-1 ink:divide-y ink:divide-line ink:md:grid-cols-2 ink:md:divide-x ink:md:divide-y-0">
                  <div className="ink:p-4">
                    <p className="ink-micro ink:mb-3 ink:text-muted">
                      Five statuses · full value
                    </p>
                    <StatusLegend />
                    <p className="ink:mt-3 ink:text-small ink:text-muted">
                      Open, in progress and waiting are 600; resolved and closed
                      drop to 500 with muted text. Settled work recedes without
                      disappearing.
                    </p>
                    <div className="ink:mt-4 ink:border-t ink:border-line ink:pt-3">
                      <p className="ink-micro ink:mb-2 ink:text-muted">
                        Desaturated · grayscale(1)
                      </p>
                      <div className="ink-greyscale">
                        <StatusLegend />
                      </div>
                    </div>
                    <p className="ink:mt-3 ink:text-small ink:text-muted">
                      Nothing changes. There is no hue to lose; the glyph, label
                      and weight survive a photocopier.
                    </p>
                  </div>
                  <div className="ink:p-4">
                    <p className="ink-micro ink:mb-3 ink:text-muted">
                      Four priorities · stacked chevrons
                    </p>
                    <PriorityLegend />
                    <ul className="ink:mt-4 ink:flex ink:flex-col ink:gap-2 ink:border-t ink:border-line ink:pt-3 ink:text-small ink:text-muted">
                      <li>
                        <span className="ink:font-medium ink:text-ink">
                          Low
                        </span>{" "}
                        — one chevron, muted.
                      </li>
                      <li>
                        <span className="ink:font-medium ink:text-ink">
                          Normal
                        </span>{" "}
                        — two chevrons, ink secondary.
                      </li>
                      <li>
                        <span className="ink:font-medium ink:text-ink">
                          High
                        </span>{" "}
                        — three chevrons at 600.
                      </li>
                      <li>
                        <span className="ink:font-medium ink:text-ink">
                          Urgent
                        </span>{" "}
                        — three chevrons on the only filled chip in a queue.
                      </li>
                    </ul>
                    <p className="ink:mt-3 ink:text-small ink:text-muted">
                      What this costs: status chips are 20–40px wider than
                      coloured dots. The queue gives status a 148px column and
                      shortens the subject. That trade is deliberate.
                    </p>
                  </div>
                </div>
              </div>
            </section>

            {/* 02 — Foundations */}
            <Section
              id="foundations"
              index="02"
              title="Foundations"
              description="The contract, not a mood board: roles, values, measured contrast, and the assignments that keep them consistent."
            >
              <Subsection
                title="Colour roles"
                note="One channel. No hue is used for meaning; measured ratios are published against the values in this file."
              >
                <DataTable
                  caption="Colour roles, tokens, values, use and measured contrast."
                  columns={[
                    { key: "role", label: "Role" },
                    { key: "token", label: "Token" },
                    { key: "value", label: "Value" },
                    { key: "use", label: "Where used" },
                    { key: "contrast", label: "Measured contrast" },
                  ]}
                  rows={colourRoles.map((role) => ({
                    role: (
                      <span className="ink:flex ink:items-center ink:gap-2">
                        <Swatch className={role.swatch} label={role.value} />
                        <span className="ink:font-medium ink:text-ink">
                          {role.role}
                        </span>
                      </span>
                    ),
                    token: (
                      <code className="ink:text-[0.6875rem] ink:text-muted">
                        {role.token}
                      </code>
                    ),
                    value: (
                      <span className="ink-num ink:text-[0.6875rem] ink:text-ink">
                        {role.value}
                      </span>
                    ),
                    use: role.use,
                    contrast: role.contrast,
                  }))}
                />
                <p className="ink:max-w-[72ch] ink:text-small ink:text-muted">
                  Invalid is not red. A field with a problem takes a 2px ink
                  border, a <code>CircleAlert</code> glyph and a text message.
                  Destructive weight comes from a 2px border and the word, not a
                  hue. This is why the greyscale proof above is meaningful.
                </p>
              </Subsection>

              <Subsection
                title="Type scale"
                note="Inter, 400–700. The display scale stops at 32/40; a queue is not a landing page."
              >
                <div className="ink:flex ink:flex-col ink:gap-3 ink:rounded-panel ink:border ink:border-line ink:p-4">
                  <span className="ink-display">Quarterly export</span>
                  <span className="ink:text-[1.5rem] ink:leading-[1.2] ink:font-semibold ink:tracking-[-0.02em]">
                    Section heading at 24/29
                  </span>
                  <span className="ink-title">
                    Ticket subject at title size
                  </span>
                  <span className="ink:text-[1rem] ink:leading-6 ink:font-semibold">
                    Subsection heading at 16/24
                  </span>
                  <span className="ink-lede">
                    A section introduction sits at 16/24, not 18 or 20.
                  </span>
                  <span className="ink-body">
                    Body copy at 14/21 carries the conversation, table subjects
                    and every form value.
                  </span>
                  <span className="ink-small ink:text-muted">
                    12/18 metadata: 12 minutes ago · TCK-1042 · 6 messages
                  </span>
                  <span className="ink-num ink:text-[0.625rem] ink:font-medium ink:text-muted">
                    nano 10/13 · TCK-1042 · 14
                  </span>
                  <span className="ink-micro ink:text-muted">
                    Micro label · uppercase · +0.08em
                  </span>
                </div>
                <DataTable
                  caption="Type scale by role, size, weight, leading, tracking and use."
                  columns={[
                    { key: "role", label: "Role" },
                    { key: "size", label: "Size" },
                    { key: "weight", label: "Weight" },
                    { key: "leading", label: "Leading" },
                    { key: "tracking", label: "Tracking" },
                    { key: "use", label: "Use" },
                  ]}
                  rows={typeRows.map((row) => ({
                    role: (
                      <span className="ink:font-medium ink:text-ink">
                        {row.role}
                      </span>
                    ),
                    size: row.size,
                    weight: row.weight,
                    leading: row.leading,
                    tracking: row.tracking,
                    use: row.use,
                  }))}
                />
              </Subsection>

              <Subsection
                title="Spacing scale"
                note="4px base. The vertical rhythm is 8/12/16 inside a row, 64 between sections."
              >
                <DataTable
                  caption="Spacing scale in steps, pixels and use."
                  columns={[
                    { key: "step", label: "Step" },
                    { key: "value", label: "Value" },
                    { key: "bar", label: "Scale" },
                    { key: "use", label: "Use" },
                  ]}
                  rows={spacingRows.map((row) => ({
                    step: <span className="ink-num">{row.step}</span>,
                    value: row.value,
                    bar: (
                      <span className="ink:flex ink:h-3 ink:items-center">
                        <span
                          className={`ink:h-2 ink:bg-ink ${row.width}`}
                          aria-hidden="true"
                        />
                      </span>
                    ),
                    use: row.use,
                  }))}
                />
              </Subsection>

              <Subsection
                title="Radius scale"
                note="Downscaled from 8/12/16. The assignment matters more than the number."
              >
                <DataTable
                  caption="Radius tokens, values and element assignments."
                  columns={[
                    { key: "token", label: "Token" },
                    { key: "value", label: "Value" },
                    { key: "sample", label: "Sample" },
                    { key: "use", label: "Assigned to" },
                  ]}
                  rows={radiusRows.map((row) => ({
                    token: (
                      <code className="ink:text-[0.6875rem] ink:text-muted">
                        {row.token}
                      </code>
                    ),
                    value: row.value,
                    sample: (
                      <span
                        aria-hidden="true"
                        className={`ink:inline-block ink:h-6 ink:w-10 ink:border ink:border-ink ink:bg-wash ${row.swatch}`}
                      />
                    ),
                    use: row.use,
                  }))}
                />
              </Subsection>

              <Subsection
                title="Border and elevation"
                note="Hairlines separate; a darker 1px boundary is the control. There is one shadow in the system."
              >
                <SpecimenGrid>
                  <div className="ink:flex ink:flex-col ink:gap-3">
                    <DataTable
                      caption="Border roles, values, use and measured contrast."
                      columns={[
                        { key: "role", label: "Role" },
                        { key: "value", label: "Value" },
                        { key: "use", label: "Use" },
                        { key: "contrast", label: "Measured" },
                      ]}
                      rows={borderRows.map((row) => ({
                        role: (
                          <span className="ink:font-medium ink:text-ink">
                            {row.role}
                          </span>
                        ),
                        value: row.value,
                        use: row.use,
                        contrast: row.contrast,
                      }))}
                    />
                  </div>
                  <div className="ink:flex ink:flex-col ink:gap-3">
                    <DataTable
                      caption="Elevation levels, tokens and use."
                      columns={[
                        { key: "level", label: "Level" },
                        { key: "token", label: "Token" },
                        { key: "value", label: "Value" },
                        { key: "use", label: "Use" },
                      ]}
                      rows={elevationRows.map((row) => ({
                        level: (
                          <span className="ink:font-medium ink:text-ink">
                            {row.level}
                          </span>
                        ),
                        token: (
                          <code className="ink:text-[0.6875rem] ink:text-muted">
                            {row.token}
                          </code>
                        ),
                        value: (
                          <span className="ink:text-[0.6875rem]">
                            {row.value}
                          </span>
                        ),
                        use: row.use,
                      }))}
                    />
                    <div className="ink:flex ink:items-center ink:gap-4 ink:rounded-panel ink:border ink:border-line ink:p-3">
                      <span className="ink:flex ink:size-14 ink:items-center ink:justify-center ink:rounded-panel ink:border ink:border-ink ink:bg-paper ink:shadow-panel ink:text-[0.625rem] ink:text-muted">
                        Panel
                      </span>
                      <p className="ink:text-small ink:text-muted">
                        The panel shadow is only legitimate with the 1px ink
                        border and only for a dialog or popover. The reference
                        would drop it; ink declares it as an addition.
                      </p>
                    </div>
                  </div>
                </SpecimenGrid>
              </Subsection>

              <Subsection
                title="Iconography"
                note="Lucide only, 1.5px stroke. Sizes: 12 micro, 14 row/control, 16 action, 20 navigation, 24 empty state."
              >
                <div className="ink:flex ink:flex-wrap ink:items-end ink:gap-6 ink:rounded-panel ink:border ink:border-line ink:p-4">
                  {[
                    { icon: Search, size: "ink:size-3", label: "12" },
                    { icon: Bell, size: "ink:size-3.5", label: "14" },
                    { icon: Filter, size: "ink:size-4", label: "16" },
                    { icon: Inbox, size: "ink:size-5", label: "20" },
                    { icon: ShieldAlert, size: "ink:size-6", label: "24" },
                  ].map(({ icon: Icon, size, label }) => (
                    <span
                      key={label}
                      className="ink:flex ink:flex-col ink:items-center ink:gap-2"
                    >
                      <Icon
                        className={`${size} ink:text-ink`}
                        aria-hidden="true"
                      />
                      <span className="ink-num ink:text-[0.625rem] ink:text-muted">
                        {label}
                      </span>
                    </span>
                  ))}
                  <Separator orientation="vertical" className="ink:h-8" />
                  <span className="ink:flex ink:items-center ink:gap-2 ink:text-small ink:text-muted">
                    <CircleDashed className="ink:size-3.5" aria-hidden="true" />
                    Open
                    <CircleDotDashed
                      className="ink:size-3.5"
                      aria-hidden="true"
                    />
                    In progress
                    <Clock className="ink:size-3.5" aria-hidden="true" />
                    Waiting
                    <Lock className="ink:size-3.5" aria-hidden="true" />
                    Internal
                  </span>
                </div>
              </Subsection>

              <Subsection
                title="Motion"
                note="Fast, mechanical, never decorative. The reduced-motion rule is part of the contract."
              >
                <DataTable
                  caption="Motion roles, durations, easing and use."
                  columns={[
                    { key: "role", label: "Role" },
                    { key: "duration", label: "Duration" },
                    { key: "easing", label: "Easing" },
                    { key: "use", label: "Use" },
                  ]}
                  rows={motionRows.map((row) => ({
                    role: (
                      <span className="ink:font-medium ink:text-ink">
                        {row.role}
                      </span>
                    ),
                    duration: row.duration,
                    easing: (
                      <code className="ink:text-[0.6875rem]">{row.easing}</code>
                    ),
                    use: row.use,
                  }))}
                />
                <p className="ink:max-w-[72ch] ink:text-small ink:text-muted">
                  Under <code>prefers-reduced-motion: reduce</code>, every
                  transition and animation is clamped to 0.01ms, the 1px press
                  shift is removed, and a spinner becomes static. The word
                  “Loading” remains, so no state depends on motion.
                </p>
              </Subsection>
            </Section>

            {/* 03 — Controls */}
            <Section
              id="controls"
              title="Controls"
              description="One control height, one focus language. Every variant is shown at every size, and nothing removes an outline without replacing it."
              index="03"
            >
              <Subsection
                title="Buttons · 5 variants × 3 sizes"
                note="Primary is the only filled action in a view. Danger is an outline with a 2px edge, not a red fill."
              >
                <div className="ink:overflow-hidden ink:rounded-panel ink:border ink:border-line">
                  <div className="ink:hidden ink:border-b ink:border-line ink:sm:grid ink:sm:grid-cols-[7rem_repeat(3,minmax(0,1fr))] ink:sm:gap-3 ink:sm:px-4 ink:sm:py-2">
                    <span className="ink-micro ink:text-muted">Variant</span>
                    <span className="ink-micro ink:text-muted">xs · 28</span>
                    <span className="ink-micro ink:text-muted">sm · 32</span>
                    <span className="ink-micro ink:text-muted">lg · 40</span>
                  </div>
                  {[
                    { variant: "primary" as const, label: "Assign" },
                    { variant: "outline" as const, label: "Cancel" },
                    { variant: "ghost" as const, label: "More" },
                    { variant: "danger" as const, label: "Suspend" },
                    { variant: "link" as const, label: "View ticket" },
                  ].map((row) => (
                    <div
                      key={row.variant}
                      className="ink:border-b ink:border-line ink:last:border-0 ink:px-4 ink:py-3 ink:sm:grid ink:sm:grid-cols-[7rem_repeat(3,minmax(0,1fr))] ink:sm:items-center ink:sm:gap-3"
                    >
                      <span className="ink-micro ink:mb-2 ink:block ink:text-muted ink:sm:mb-0">
                        {row.variant}
                      </span>
                      {(["xs", "sm", "lg"] as const).map((size) => (
                        <div
                          key={size}
                          className="ink:mb-2 ink:flex ink:items-center ink:gap-2 ink:last:mb-0 ink:sm:mb-0"
                        >
                          <span className="ink-micro ink:w-6 ink:text-muted ink:sm:hidden">
                            {size}
                          </span>
                          <Button variant={row.variant} size={size}>
                            {row.label}
                          </Button>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
                <div className="ink:flex ink:flex-wrap ink:items-center ink:gap-2">
                  <IconButton label="Search" size="xs" variant="outline">
                    <Search className="ink:size-3.5" aria-hidden="true" />
                  </IconButton>
                  <IconButton label="Search" size="sm" variant="outline">
                    <Search className="ink:size-4" aria-hidden="true" />
                  </IconButton>
                  <IconButton label="Search" size="lg" variant="outline">
                    <Search className="ink:size-4" aria-hidden="true" />
                  </IconButton>
                  <IconButton label="Add" size="sm" variant="primary">
                    <Plus className="ink:size-4" aria-hidden="true" />
                  </IconButton>
                  <span className="ink:text-small ink:text-muted">
                    Icon buttons: 28 / 32 / 40, always named.
                  </span>
                </div>
              </Subsection>

              <SpecimenGrid>
                <Specimen
                  title="Field · label · hint · error"
                  note="Errors sit beside the field and repeat in a summary."
                >
                  <div className="ink:flex ink:flex-col ink:gap-4">
                    <Field
                      id="ctrl-email"
                      label="Work email"
                      hint="Used for sign-in and ticket notifications."
                    >
                      <Input
                        id="ctrl-email"
                        type="email"
                        placeholder="name@example.com"
                        aria-describedby="ctrl-email-hint"
                      />
                    </Field>
                    <Field
                      id="ctrl-email-invalid"
                      label="Work email"
                      error="Enter a complete email address."
                    >
                      <Input
                        id="ctrl-email-invalid"
                        type="email"
                        defaultValue="elena@"
                        invalid
                        aria-invalid="true"
                        aria-describedby="ctrl-email-invalid-error"
                      />
                    </Field>
                    <Field
                      id="ctrl-email-disabled"
                      label="Work email"
                      hint="Changed by an owner."
                    >
                      <Input
                        id="ctrl-email-disabled"
                        defaultValue="elena@fieldandco.example"
                        disabled
                        aria-describedby="ctrl-email-disabled-hint"
                      />
                    </Field>
                  </div>
                </Specimen>

                <Specimen
                  title="Textarea and select"
                  note="Same 1px boundary, 6px radius, 14px value."
                >
                  <div className="ink:flex ink:flex-col ink:gap-4">
                    <Field id="ctrl-note" label="Internal note">
                      <Textarea
                        id="ctrl-note"
                        placeholder="Visible to staff only…"
                      />
                    </Field>
                    <Field id="ctrl-status" label="Status">
                      <Select
                        id="ctrl-status"
                        defaultValue="open"
                        options={STATUSES.map((status) => ({
                          value: status,
                          label: status
                            .replaceAll("_", " ")
                            .replace(/^\w/, (letter) => letter.toUpperCase()),
                        }))}
                      />
                    </Field>
                  </div>
                </Specimen>

                <Specimen
                  title="Checkbox"
                  note="A filled ink square plus a tick. Disabled is a lighter edge, not a lower-contrast label."
                >
                  <div className="ink:flex ink:flex-col ink:gap-3">
                    <Checkbox label="Notify the assignee" defaultChecked />
                    <Checkbox label="Add me as a watcher" />
                    <Checkbox
                      label="Send a copy to the customer"
                      disabled
                      defaultChecked
                    />
                  </div>
                </Specimen>

                <Specimen
                  title="Chip / tag"
                  note="999px, 1px control edge, 11px label. A remove action has a 24px target."
                >
                  <div className="ink:flex ink:flex-wrap ink:items-center ink:gap-2">
                    <Chip>Billing</Chip>
                    <Chip>Export</Chip>
                    <Chip>Enterprise</Chip>
                    <Chip removeLabel="Remove Billing tag">Billing</Chip>
                    <Chip removeLabel="Remove Export tag">Export</Chip>
                  </div>
                </Specimen>

                <Specimen
                  title="Avatar"
                  note="Initials only. 24 / 28 / 32 / 40; a circle is the one soft shape."
                >
                  <div className="ink:flex ink:flex-wrap ink:items-end ink:gap-4">
                    {[
                      ["MO", "Maya Okonkwo", "xs"],
                      ["DR", "Daniel Reyes", "sm"],
                      ["PN", "Priya Nair", "md"],
                      ["EF", "Elena Fischer", "lg"],
                    ].map(([initials, name, size]) => (
                      <span
                        key={size}
                        className="ink:flex ink:flex-col ink:items-center ink:gap-1"
                      >
                        <Avatar
                          initials={initials}
                          name={name}
                          size={size as "xs" | "sm" | "md" | "lg"}
                        />
                        <span className="ink:text-[0.625rem] ink:text-muted">
                          {size}
                        </span>
                      </span>
                    ))}
                  </div>
                </Specimen>

                <Specimen
                  title="Separator · skeleton · spinner"
                  note="Rules are 1px; placeholders are line-soft; loading always has a word."
                >
                  <div className="ink:flex ink:flex-col ink:gap-3">
                    <div className="ink:flex ink:flex-col ink:gap-2">
                      <span className="ink:text-small">Conversation</span>
                      <Separator />
                      <span className="ink:text-small ink:text-muted">
                        Internal note
                      </span>
                    </div>
                    <div className="ink:flex ink:flex-col ink:gap-2">
                      <Skeleton className="ink:h-3.5 ink:w-full" />
                      <Skeleton className="ink:h-3.5 ink:w-3/4" />
                    </div>
                    <div className="ink:flex ink:items-center ink:gap-6">
                      <Spinner label="Loading tickets" />
                      <span className="ink:text-small ink:text-muted">
                        <Kbd>/</Kbd> focuses search
                      </span>
                    </div>
                  </div>
                </Specimen>
              </SpecimenGrid>
            </Section>

            {/* 04 — State matrix */}
            <Section
              id="states"
              title="State matrix"
              description="Button, Input and QueueRow in nine states. Static renderings use the production declarations, so the cells can be compared without a mouse."
              index="04"
            >
              <StateMatrix />
            </Section>

            {/* 05 — Product components */}
            <Section
              id="product"
              title="Product components"
              description="The P-08 and P-10 vocabulary, rendered from the shared fixture. Every status and every priority appears; nothing is invented."
              index="05"
            >
              <Subsection
                title="Status and priority"
                note="The two channels that replace colour. Both always carry their label."
              >
                <Specimen
                  title="StatusBadge · PriorityIndicator"
                  note="Full value and desaturated, side by side"
                >
                  <div className="ink:flex ink:flex-col ink:gap-4">
                    <StatusLegend />
                    <PriorityLegend />
                    <div className="ink:flex ink:flex-col ink:gap-2 ink:border-t ink:border-line ink:pt-3">
                      <span className="ink-micro ink:text-muted">
                        Desaturated row
                      </span>
                      <div className="ink-greyscale">
                        <StatusLegend />
                      </div>
                    </div>
                  </div>
                </Specimen>
              </Subsection>

              <Subsection
                title="FilterBar"
                note="Every filter and search term lives in the URL. A chip is removable; “Clear all” is a text action."
              >
                <Specimen
                  title="FilterBar"
                  note="14 tickets, three active filters"
                >
                  <FilterBar count={tickets.length} />
                </Specimen>
              </Subsection>

              <Subsection
                title="QueueTable and QueueRow"
                note="40px rows at desktop. Below lg the same records stack into two-line rows."
              >
                <QueueTable rows={tickets.slice(0, 8)} />
                <div className="ink:rounded-panel ink:border ink:border-line">
                  <div className="ink:border-b ink:border-line ink:px-3 ink:py-2">
                    <span className="ink-micro ink:text-muted">
                      Narrow QueueRow · hover and focus are real states
                    </span>
                  </div>
                  <div className="ink:flex ink:flex-col">
                    <QueueRow ticket={tickets[0]} className="ink-force-hover" />
                    <QueueRow
                      ticket={tickets[2]}
                      className="ink-force-focus-inset"
                    />
                  </div>
                </div>
                <Pagination />
              </Subsection>

              <Subsection
                title="TicketHeader · Message · InternalNote"
                note="The conversation is a document, not a chat. Internal notes are dashed and labelled."
              >
                <div className="ink:rounded-panel ink:border ink:border-line">
                  <div className="ink:p-4">
                    <TicketHeader />
                  </div>
                  <div className="ink:px-4">
                    {conversation.slice(0, 3).map((message, index) => (
                      <MessageCard
                        key={message.id}
                        message={message}
                        index={index}
                      />
                    ))}
                    <InternalNote message={conversation[3]} />
                  </div>
                </div>
              </Subsection>

              <SpecimenGrid>
                <Specimen
                  title="Composer"
                  note="The textarea is the control; the toolbar is a second row."
                >
                  <Composer idPrefix="product" />
                </Specimen>
                <Specimen
                  title="ContextRail"
                  note="Assignee, priority, status, requester, attachments, history."
                >
                  <div className="ink:max-w-sm">
                    <ContextRail />
                  </div>
                </Specimen>
              </SpecimenGrid>

              <Subsection
                title="Members · Invitations · Audit"
                note="Dense records: identity first, role and status second, actions last."
              >
                <SpecimenGrid>
                  <Specimen
                    title="MemberRow"
                    note="Owner is protected, not disabled"
                  >
                    <MemberList />
                    <p className="ink:mt-3 ink:text-small ink:text-muted">
                      {members.length} membership records in the fixture; the
                      owner row carries no removal action and says why.
                    </p>
                  </Specimen>
                  <Specimen title="InvitationRow" note="Pending and expired">
                    <InvitationList />
                    <p className="ink:mt-3 ink:text-small ink:text-muted">
                      {invitations.length} invitations. A resend revokes the
                      previous link; the raw link is shown once.
                    </p>
                  </Specimen>
                </SpecimenGrid>
                <Specimen title="AuditRow" note="Actor, action, target, time">
                  <AuditList />
                </Specimen>
              </Subsection>

              <Subsection
                title="Notifications · Confirmation · Refusal"
                note="The only popover and dialog in the system: 1px ink border plus the single panel shadow."
              >
                <SpecimenGrid>
                  <Specimen
                    title="NotificationPanel"
                    note="Anchored to the bell; closes into the ticket"
                  >
                    <NotificationPanel />
                  </Specimen>
                  <Specimen
                    title="ConfirmDialog"
                    note="States the consequence; returns focus to the row action"
                  >
                    <ConfirmDialog />
                  </Specimen>
                </SpecimenGrid>
              </Subsection>

              <Subsection
                title="EmptyState · all four cases"
                note="No data, no matches, filters exclude everything, and role refusal each get their own copy."
              >
                <div className="ink:grid ink:grid-cols-1 ink:gap-4 ink:md:grid-cols-2">
                  <EmptyState id="nothing-yet" />
                  <EmptyState id="no-matches" />
                  <EmptyState id="filtered-to-nothing" />
                  <EmptyState id="permission-denied" />
                </div>
              </Subsection>

              <Subsection
                title="AccessDenied"
                note="P-23, the full page. Not found and no membership use P-21 and never confirm existence."
              >
                <AccessDenied />
              </Subsection>
            </Section>

            {/* 06 — Composition */}
            <Section
              id="composition"
              title="Composition"
              description="App scale, not landing-page scale: a persistent staff shell and a ticket detail with a context rail."
              index="06"
            >
              <Subsection
                title="Staff shell"
                note="Sidebar 212px, header 48px, queue at 40px rows. The active nav item is the single dark surface."
              >
                <StaffShell />
              </Subsection>
              <Subsection
                title="Ticket detail"
                note="Conversation 1fr, context rail 17rem. The rail moves above the thread below lg."
              >
                <StaffTicketDetail />
              </Subsection>
              <div className="ink:grid ink:grid-cols-1 ink:gap-3 ink:sm:grid-cols-3">
                {[
                  ["Row height", "40px", "Two-line at 390"],
                  ["Control height", "32px", "44px touch in customer shell"],
                  ["Rail width", "17rem", "Summary above thread at 390"],
                ].map(([term, value, note]) => (
                  <div
                    key={term}
                    className="ink:rounded-panel ink:border ink:border-line ink:p-3"
                  >
                    <p className="ink-micro ink:text-muted">{term}</p>
                    <p className="ink:mt-1 ink:text-title ink:text-ink">
                      {value}
                    </p>
                    <p className="ink:text-small ink:text-muted">{note}</p>
                  </div>
                ))}
              </div>
            </Section>

            {/* 07 — Customer shell */}
            <Section
              id="customer"
              title="Customer shell"
              description="The quiet counterpart: one top bar, one column, no queue vocabulary. Visibly a different shell."
              index="07"
            >
              <Subsection
                title="Request list"
                note="No sidebar, no priority, no assignee, no other customers. “Waiting for you”, never “Waiting for customer”."
              >
                <CustomerShell />
              </Subsection>
              <Subsection
                title="Request detail with composer"
                note="Public messages only. A resolved reply warns that it reopens; a closed request has no composer."
              >
                <CustomerTicketDetail />
              </Subsection>
              <div className="ink:grid ink:grid-cols-1 ink:gap-3 ink:md:grid-cols-2">
                <div className="ink:rounded-panel ink:border ink:border-ink ink:p-4">
                  <p className="ink-micro ink:mb-2 ink:text-ink">Staff shell</p>
                  <ul className="ink:flex ink:flex-col ink:gap-1 ink:text-small ink:text-ink-2">
                    <li>Sidebar + global header</li>
                    <li>Queue, priority, assignee, internal notes</li>
                    <li>Dense 40px rows, table at ≥ lg</li>
                    <li>Status: “Waiting for customer”</li>
                  </ul>
                </div>
                <div className="ink:rounded-panel ink:border ink:border-line ink:p-4">
                  <p className="ink-micro ink:mb-2 ink:text-muted">
                    Customer shell
                  </p>
                  <ul className="ink:flex ink:flex-col ink:gap-1 ink:text-small ink:text-muted">
                    <li>Top bar only</li>
                    <li>Requests, replies, attachments</li>
                    <li>One calm column, 44rem</li>
                    <li>Status: “Waiting for you”</li>
                  </ul>
                </div>
              </div>
            </Section>

            {/* 08 — Responsive */}
            <Section
              id="responsive"
              title="Responsive"
              description="Three widths, three densities. The narrow composition is rendered, not described."
              index="08"
            >
              <div className="ink:grid ink:grid-cols-1 ink:gap-4 ink:lg:grid-cols-3">
                {[
                  {
                    width: "1440",
                    title: "Full desk",
                    items: [
                      "Sidebar 212px, persistent",
                      "Queue table, six columns, 40px rows",
                      "Context rail 17rem beside the thread",
                      "Composer inline, 24px panel padding",
                    ],
                  },
                  {
                    width: "1024",
                    title: "Small laptop",
                    items: [
                      "Sidebar persists; content 776px",
                      "Subject column shortens, still six columns",
                      "Rail stays beside at 17rem",
                      "Filter chips wrap before the count drops",
                    ],
                  },
                  {
                    width: "390",
                    title: "Phone",
                    items: [
                      "Sidebar becomes a drawer; header 48px",
                      "Rows stack into two-line records",
                      "Filters become a sheet",
                      "Rail summary above the thread",
                      "No horizontal page scroll",
                    ],
                  },
                ].map((frame) => (
                  <div
                    key={frame.width}
                    className="ink:flex ink:flex-col ink:gap-3 ink:rounded-panel ink:border ink:border-line ink:p-4"
                  >
                    <div className="ink:flex ink:items-baseline ink:justify-between ink:gap-2">
                      <span className="ink-num ink:text-[1.5rem] ink:font-semibold ink:leading-none">
                        {frame.width}
                      </span>
                      <span className="ink-micro ink:text-muted">
                        {frame.title}
                      </span>
                    </div>
                    <ul className="ink:flex ink:flex-col ink:gap-1.5 ink:border-t ink:border-line ink:pt-3 ink:text-small ink:text-muted">
                      {frame.items.map((item) => (
                        <li key={item} className="ink:flex ink:gap-2">
                          <span aria-hidden="true" className="ink:text-muted">
                            —
                          </span>
                          {item}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
              <div className="ink:flex ink:flex-col ink:gap-3">
                <div className="ink:flex ink:flex-wrap ink:items-baseline ink:justify-between ink:gap-2">
                  <h3 className="ink:text-[1rem] ink:leading-6 ink:font-semibold">
                    Rendered narrow composition · 390px
                  </h3>
                  <p className="ink:text-small ink:text-muted">
                    The frame is 390px and shrinks with the viewport; the page
                    itself never scrolls sideways.
                  </p>
                </div>
                <NarrowStaff />
              </div>
            </Section>

            {/* 09 — Accessibility */}
            <Section
              id="accessibility"
              title="Accessibility contract"
              description="Numeric gates, focus order and return, live-region copy, and every text/background pair used on this page."
              index="09"
            >
              <Subsection
                title="Gates"
                note="WCAG 2.2 AA is the floor. The focus and control-boundary values are the two the application currently fails."
              >
                <DataTable
                  caption="Accessibility gates and thresholds."
                  columns={[
                    { key: "gate", label: "Gate" },
                    { key: "threshold", label: "Threshold" },
                    { key: "note", label: "Applies to" },
                  ]}
                  rows={accessGates.map((row) => ({
                    gate: (
                      <span className="ink:font-medium ink:text-ink">
                        {row.gate}
                      </span>
                    ),
                    threshold: row.threshold,
                    note: row.note,
                  }))}
                />
              </Subsection>

              <SpecimenGrid>
                <Specimen
                  title="Focus order"
                  note="Document order; no arrow-key model in the queue"
                >
                  <ol className="ink:flex ink:flex-col ink:gap-2">
                    {focusOrder.map((item, index) => (
                      <li
                        key={item}
                        className="ink:flex ink:gap-2 ink:text-small"
                      >
                        <span className="ink-num ink:shrink-0 ink:text-muted">
                          {String(index + 1).padStart(2, "0")}
                        </span>
                        <span className="ink:text-ink-2">{item}</span>
                      </li>
                    ))}
                  </ol>
                </Specimen>
                <Specimen
                  title="Focus return"
                  note="The trigger always gets focus back"
                >
                  <ul className="ink:flex ink:flex-col ink:gap-3 ink:text-small ink:text-ink-2">
                    <li>
                      <span className="ink:font-semibold ink:text-ink">
                        Dialog closes.
                      </span>{" "}
                      Focus returns to the control that opened it.
                    </li>
                    <li>
                      <span className="ink:font-semibold ink:text-ink">
                        Destructive confirmation.
                      </span>{" "}
                      Focus moves to the affected row; if the row is gone, to
                      the heading.
                    </li>
                    <li>
                      <span className="ink:font-semibold ink:text-ink">
                        Notification panel.
                      </span>{" "}
                      Escape closes it and returns focus to the bell.
                    </li>
                    <li>
                      <span className="ink:font-semibold ink:text-ink">
                        After send.
                      </span>{" "}
                      Focus moves to the new message or updated status, with a
                      polite announcement.
                    </li>
                  </ul>
                </Specimen>
              </SpecimenGrid>

              <Subsection
                title="Live regions"
                note="Polite by default. A live arrival never steals focus."
              >
                <DataTable
                  caption="Live region events and announcements."
                  columns={[
                    { key: "event", label: "Event" },
                    { key: "announcement", label: "Announcement" },
                  ]}
                  rows={liveRegions.map((row) => ({
                    event: (
                      <span className="ink:font-medium ink:text-ink">
                        {row.event}
                      </span>
                    ),
                    announcement: row.announcement,
                  }))}
                />
              </Subsection>

              <Subsection
                title="Never colour-only"
                note="Status and priority carry text, a glyph and a weight tier. The grayscale row in the thesis is the proof."
              >
                <div className="ink:flex ink:flex-col ink:gap-3 ink:rounded-panel ink:border ink:border-ink ink:p-4">
                  <div className="ink:flex ink:flex-wrap ink:items-center ink:gap-3">
                    <StatusBadge status="waiting_for_customer" />
                    <PriorityIndicator priority="urgent" />
                    <span className="ink:text-small ink:text-muted">
                      11px label + lucide glyph + 600 weight / filled ink.
                      Remove any one and the other two still distinguish the
                      state.
                    </span>
                  </div>
                  <div className="ink:flex ink:flex-wrap ink:items-center ink:gap-3 ink:border-t ink:border-line ink:pt-3">
                    <StatusBadge status="resolved" />
                    <PriorityIndicator priority="urgent" />
                    <span className="ink:text-small ink:text-muted">
                      Settled states drop to 500 and muted text, so urgency
                      cannot be mistaken for settlement.
                    </span>
                  </div>
                </div>
              </Subsection>

              <Subsection
                title="Measured contrast table"
                note="Computed from the values in theme.css with the WCAG 2.x relative-luminance formula. Every pair used on the page appears."
              >
                <DataTable
                  caption="Text and background contrast pairs with measured ratios."
                  columns={[
                    { key: "pair", label: "Pair" },
                    { key: "ratio", label: "Measured" },
                    { key: "use", label: "Use" },
                  ]}
                  rows={contrastRows.map((row) => ({
                    pair: (
                      <span className="ink:font-medium ink:text-ink">
                        {row.pair}
                      </span>
                    ),
                    ratio: (
                      <span className="ink-num ink:font-semibold ink:text-ink">
                        {row.ratio}
                      </span>
                    ),
                    use: row.use,
                  }))}
                />
              </Subsection>
            </Section>

            {/* 10 — Do / Don't */}
            <Section
              id="do-dont"
              title="Do / Don't"
              description="Specific to this direction. Most of them are about resisting the impulse to add a surface, a radius or a colour."
              index="10"
            >
              <div className="ink:grid ink:grid-cols-1 ink:gap-6 ink:lg:grid-cols-2">
                <div className="ink:flex ink:flex-col ink:gap-3">
                  <h3 className="ink:flex ink:items-center ink:gap-2 ink:text-[1rem] ink:font-semibold">
                    <span className="ink:flex ink:size-5 ink:items-center ink:justify-center ink:rounded-tag ink:border ink:border-ink">
                      <Check className="ink:size-3" aria-hidden="true" />
                    </span>
                    Do
                  </h3>
                  <ol className="ink:flex ink:flex-col ink:divide-y ink:divide-line ink:rounded-panel ink:border ink:border-line">
                    {dos.map((item, index) => (
                      <li
                        key={item.title}
                        className="ink:flex ink:gap-3 ink:p-3"
                      >
                        <span className="ink-num ink:shrink-0 ink:text-[0.625rem] ink:text-muted">
                          {String(index + 1).padStart(2, "0")}
                        </span>
                        <span>
                          <span className="ink:block ink:text-body ink:font-semibold ink:text-ink">
                            {item.title}
                          </span>
                          <span className="ink:mt-0.5 ink:block ink:text-small ink:text-muted">
                            {item.body}
                          </span>
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>
                <div className="ink:flex ink:flex-col ink:gap-3">
                  <h3 className="ink:flex ink:items-center ink:gap-2 ink:text-[1rem] ink:font-semibold">
                    <span className="ink:flex ink:size-5 ink:items-center ink:justify-center ink:rounded-tag ink:border ink:border-control">
                      <X className="ink:size-3" aria-hidden="true" />
                    </span>
                    Don&apos;t
                  </h3>
                  <ol className="ink:flex ink:flex-col ink:divide-y ink:divide-line ink:rounded-panel ink:border ink:border-line">
                    {donts.map((item, index) => (
                      <li
                        key={item.title}
                        className="ink:flex ink:gap-3 ink:p-3"
                      >
                        <span className="ink-num ink:shrink-0 ink:text-[0.625rem] ink:text-muted">
                          {String(index + 1).padStart(2, "0")}
                        </span>
                        <span>
                          <span className="ink:block ink:text-body ink:font-semibold ink:text-ink">
                            {item.title}
                          </span>
                          <span className="ink:mt-0.5 ink:block ink:text-small ink:text-muted">
                            {item.body}
                          </span>
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>
              </div>
            </Section>

            {/* 11 — Tokens */}
            <Section
              id="tokens"
              title="Token reference"
              description="The copy-pasteable block that would become DESIGN.md front matter. Tailwind emits these as --ink-* under prefix(ink)."
              index="11"
            >
              <div className="ink:overflow-hidden ink:rounded-panel ink:border ink:border-ink">
                <div className="ink:flex ink:flex-wrap ink:items-baseline ink:justify-between ink:gap-2 ink:border-b ink:border-line ink:px-4 ink:py-2.5">
                  <span className="ink-micro ink:text-ink">
                    theme.css · source tokens
                  </span>
                  <span className="ink:text-small ink:text-muted">
                    No !important · no inline colour · no source-brand asset
                  </span>
                </div>
                <pre className="ink-scroll ink:max-w-full ink:overflow-x-auto ink:p-4 ink:text-[0.75rem] ink:leading-5 ink:text-ink-2">
                  <code>{tokenCss}</code>
                </pre>
              </div>
              <div className="ink:grid ink:grid-cols-1 ink:gap-3 ink:sm:grid-cols-3">
                {[
                  ["Prefix", "ink:", "Utilities and theme variables"],
                  ["Variants", "ink:hover:", "Prefix sits before the variant"],
                  ["Reduced motion", "0.01ms", "No transform, no parallax"],
                ].map(([term, value, note]) => (
                  <div
                    key={term}
                    className="ink:rounded-panel ink:border ink:border-line ink:p-3"
                  >
                    <p className="ink-micro ink:text-muted">{term}</p>
                    <p className="ink:mt-1 ink:text-body ink:font-semibold">
                      {value}
                    </p>
                    <p className="ink:text-small ink:text-muted">{note}</p>
                  </div>
                ))}
              </div>
              <p className="ink:max-w-[72ch] ink:text-small ink:text-muted">
                Provenance: Hellotime reference, read from the frozen file at
                <code className="ink:mx-1">
                  _shared/references/ink-hellotime.md
                </code>
                . The reference&apos;s 80px display, gradient, 16px cards, 8px
                shadows-as-none and marketing layout are not carried into the
                application. The dialog shadow is declared as an addition.
              </p>
            </Section>

            <footer className="ink:flex ink:flex-wrap ink:items-baseline ink:justify-between ink:gap-2 ink:border-t ink:border-line ink:pt-6">
              <span className="ink-micro ink:text-muted">
                ink · direction 01 of 03
              </span>
              <Link
                href="/design/directions"
                className="ink:inline-flex ink:items-center ink:gap-1 ink:rounded-[3px] ink:text-small ink:font-medium ink:underline ink:decoration-control ink:underline-offset-4 ink:hover:decoration-ink"
              >
                <ChevronLeft className="ink:size-3.5" aria-hidden="true" />
                Back to directions
              </Link>
            </footer>
          </main>
        </div>
      </div>
    </div>
  );
}
