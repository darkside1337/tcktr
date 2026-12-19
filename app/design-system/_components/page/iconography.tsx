import { cn } from "cn";
import {
  ArrowDown,
  ArrowUp,
  Bell,
  Check,
  ChevronDown,
  CircleCheck,
  CircleDashed,
  CircleDot,
  CircleSlash,
  Clock3,
  Copy,
  Lock,
  Mail,
  Minus,
  MoreHorizontal,
  Plus,
  Search,
  Settings,
  ShieldOff,
  SlidersHorizontal,
  TriangleAlert,
  UserCog,
  UserPlus,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";

import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

import {
  CAP,
  FOCUS_RING,
  Subhead,
} from "@/app/design-system/_components/vocabulary";
import { Section } from "./shared";

const SIZES: Array<{
  px: number;
  className: string;
  use: string;
  icon: LucideIcon;
}> = [
  {
    px: 12,
    className: "size-3",
    use: "Inline meta inside a caption, next to a count or a timestamp.",
    icon: Clock3,
  },
  {
    px: 14,
    className: "size-3.5",
    use: "Default glyph: status, priority and chip icons.",
    icon: CircleCheck,
  },
  {
    px: 16,
    className: "size-4",
    use: "Control and navigation: buttons, fields, the sidebar.",
    icon: Search,
  },
  {
    px: 20,
    className: "size-5",
    use: "Header and empty states only; never inside a row.",
    icon: Bell,
  },
];

const INVENTORY: Array<{
  domain: string;
  note: string;
  icons: Array<{ icon: LucideIcon; name: string; use: string }>;
}> = [
  {
    domain: "Status",
    note: "The dot, glyph and label travel together",
    icons: [
      { icon: CircleDot, name: "CircleDot", use: "Open." },
      { icon: CircleDashed, name: "CircleDashed", use: "In progress." },
      { icon: Clock3, name: "Clock3", use: "Waiting for the customer." },
      { icon: CircleCheck, name: "CircleCheck", use: "Resolved." },
      { icon: CircleSlash, name: "CircleSlash", use: "Closed." },
    ],
  },
  {
    domain: "Priority",
    note: "Direction plus colour, never colour alone",
    icons: [
      { icon: ArrowDown, name: "ArrowDown", use: "Low." },
      { icon: Minus, name: "Minus", use: "Normal." },
      { icon: ArrowUp, name: "ArrowUp", use: "High." },
      { icon: TriangleAlert, name: "TriangleAlert", use: "Urgent." },
    ],
  },
  {
    domain: "Actions",
    note: "Every one is either labelled or aria-hidden",
    icons: [
      {
        icon: Search,
        name: "Search",
        use: "Search fields and the queue filter.",
      },
      { icon: Plus, name: "Plus", use: "Add, invite or create." },
      {
        icon: MoreHorizontal,
        name: "MoreHorizontal",
        use: "Row overflow menu; always has an aria-label.",
      },
      {
        icon: ChevronDown,
        name: "ChevronDown",
        use: "Select, menu and organisation switch disclosure.",
      },
      { icon: Check, name: "Check", use: "Selected option, copied, resolved." },
      { icon: X, name: "X", use: "Dismiss, clear or close." },
      {
        icon: SlidersHorizontal,
        name: "SlidersHorizontal",
        use: "Filters and view options.",
      },
      {
        icon: Lock,
        name: "Lock",
        use: "Internal note, read-only and restricted.",
      },
      { icon: Bell, name: "Bell", use: "Notifications." },
      { icon: Copy, name: "Copy", use: "Copy a code sample or a ticket key." },
    ],
  },
  {
    domain: "Identity",
    note: "People, place and permission",
    icons: [
      { icon: Users, name: "Users", use: "Members and assignee groups." },
      { icon: UserPlus, name: "UserPlus", use: "Invite someone." },
      { icon: UserCog, name: "UserCog", use: "Role or assignee change." },
      { icon: Mail, name: "Mail", use: "Invitations." },
      { icon: Settings, name: "Settings", use: "Organisation settings." },
      {
        icon: ShieldOff,
        name: "ShieldOff",
        use: "No access, or a permission you lack.",
      },
    ],
  },
];

const ICON_DOS = [
  "Pair a decorative glyph with a text label and mark it aria-hidden.",
  "Give an icon-only control an aria-label that names the action, not the glyph.",
  "Hold stroke width at 1.5 and size at 12, 14, 16 or 20.",
];

const ICON_DONTS = [
  "Do not let an icon carry status alone; the dot, glyph and label travel together.",
  "Do not let colour be the only difference between two icons.",
  "Do not go below 12px or above 20px in product chrome.",
];

function RuleList({
  items,
  icon: Icon,
  tone,
}: {
  items: string[];
  icon: LucideIcon;
  tone: string;
}) {
  return (
    <ol className="divide-y divide-border rounded-xl border border-border bg-card">
      {items.map((item) => (
        <li key={item} className="flex gap-3 px-4 py-3">
          <Icon
            aria-hidden="true"
            strokeWidth={1.5}
            className={cn("mt-0.5 size-3.5 shrink-0", tone)}
          />
          <span className="text-base leading-[1.5] text-foreground">
            {item}
          </span>
        </li>
      ))}
    </ol>
  );
}

export function Iconography() {
  return (
    <Section
      id="iconography"
      title="Iconography"
      description="Lucide, stroke 1.5, four sizes. An icon is decoration beside a label or the whole label of a control; nothing in between."
    >
      <div className="space-y-8">
        <div>
          <Subhead note="12 · 14 · 16 · 20px">Size scale</Subhead>
          <div className="divide-y divide-border rounded-xl border border-border bg-card">
            {SIZES.map((size) => {
              const Icon = size.icon;

              return (
                <div
                  key={size.px}
                  className="flex items-center gap-3 px-4 py-3"
                >
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-md border border-border bg-muted text-foreground">
                    <Icon
                      aria-hidden="true"
                      strokeWidth={1.5}
                      className={size.className}
                    />
                  </span>
                  <code className={cn(CAP, "w-16 shrink-0 font-mono")}>
                    {size.px}px
                  </code>
                  <code
                    className={cn(
                      CAP,
                      "hidden w-24 shrink-0 font-mono sm:block",
                    )}
                  >
                    {size.className}
                  </code>
                  <span className={CAP}>{size.use}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <div className="rounded-xl border border-border bg-card p-4">
            <p className="text-[13px] leading-5 font-medium text-foreground">
              Stroke
            </p>
            <div className="mt-3 flex items-center gap-3">
              <Search
                aria-hidden="true"
                strokeWidth={1.5}
                className="size-4 text-foreground"
              />
              <Search
                aria-hidden="true"
                strokeWidth={1.5}
                className="size-5 text-foreground"
              />
              <span className={CAP}>
                1.5 everywhere. A heavier glyph reads as emphasis the label did
                not earn.
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-card p-4">
            <p className="text-[13px] leading-5 font-medium text-foreground">
              Decorative or meaningful
            </p>
            <div className="mt-3 space-y-3">
              <span className="inline-flex items-center gap-1.5 text-[13px] leading-5 text-foreground">
                <Bell
                  aria-hidden="true"
                  strokeWidth={1.5}
                  className="size-3.5 text-muted-foreground"
                />
                Notifications
              </span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  aria-label="Notifications"
                  className={cn(
                    "inline-flex size-8 items-center justify-center rounded-full border border-input text-foreground",
                    FOCUS_RING,
                  )}
                >
                  <Bell
                    aria-hidden="true"
                    strokeWidth={1.5}
                    className="size-3.5"
                  />
                </button>
                <span className={CAP}>
                  Decorative: aria-hidden beside a label. Icon-only: the control
                  carries the aria-label, the glyph stays aria-hidden.
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-6">
          {INVENTORY.map((group) => (
            <div key={group.domain}>
              <Subhead note={group.note}>{group.domain}</Subhead>
              <div className="overflow-x-auto rounded-xl border border-border bg-card">
                <Table className="min-w-[520px]">
                  <TableCaption className="sr-only">
                    {group.domain} icons
                  </TableCaption>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="w-16 px-4 py-2">Icon</TableHead>
                      <TableHead className="px-4 py-2">Name</TableHead>
                      <TableHead className="px-4 py-2">When to use</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {group.icons.map((entry) => {
                      const Icon = entry.icon;

                      return (
                        <TableRow
                          key={entry.name}
                          className="hover:bg-transparent"
                        >
                          <TableCell className="px-4 py-2.5">
                            <Icon
                              aria-hidden="true"
                              strokeWidth={1.5}
                              className="size-4 text-muted-foreground"
                            />
                          </TableCell>
                          <TableCell className="px-4 py-2.5 font-mono text-[13px] leading-5 text-foreground">
                            {entry.name}
                          </TableCell>
                          <TableCell className="px-4 py-2.5 text-[13px] leading-5 whitespace-normal text-muted-foreground">
                            {entry.use}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </div>
          ))}
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <div>
            <Subhead>Do</Subhead>
            <RuleList items={ICON_DOS} icon={Check} tone="text-foreground" />
          </div>
          <div>
            <Subhead>Don’t</Subhead>
            <RuleList
              items={ICON_DONTS}
              icon={X}
              tone="text-muted-foreground"
            />
          </div>
        </div>
      </div>
    </Section>
  );
}
