import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import {
  ArrowLeftIcon,
  CheckCircle2Icon,
  InboxIcon,
  PlusIcon,
  SearchIcon,
  SendIcon,
} from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

import { ToastDemo } from "./toast-demo";

export const metadata: Metadata = {
  title: "Design system — Tcktr",
};

const statusItems = [
  { label: "Open", value: "open" },
  { label: "In progress", value: "in_progress" },
  { label: "Waiting for customer", value: "waiting_for_customer" },
  { label: "Resolved", value: "resolved" },
  { label: "Closed", value: "closed" },
];

const colourRoles = [
  { name: "background / foreground", sample: "bg-background text-foreground" },
  { name: "card / card-foreground", sample: "bg-card text-card-foreground" },
  {
    name: "popover / popover-foreground",
    sample: "bg-popover text-popover-foreground",
  },
  {
    name: "primary / primary-foreground",
    sample: "bg-primary text-primary-foreground",
  },
  {
    name: "secondary / secondary-foreground",
    sample: "bg-secondary text-secondary-foreground",
  },
  {
    name: "muted / muted-foreground",
    sample: "bg-muted text-muted-foreground",
  },
  {
    name: "accent / accent-foreground",
    sample: "bg-accent text-accent-foreground",
  },
  {
    name: "destructive (tinted)",
    sample: "bg-destructive/10 text-destructive",
  },
];

const ticketStatuses = [
  {
    label: "Open",
    sample: "bg-ticket-status-open text-ticket-status-open-foreground",
  },
  {
    label: "In progress",
    sample:
      "bg-ticket-status-in-progress text-ticket-status-in-progress-foreground",
  },
  {
    label: "Waiting for customer",
    sample:
      "bg-ticket-status-waiting-for-customer text-ticket-status-waiting-for-customer-foreground",
  },
  {
    label: "Resolved",
    sample: "bg-ticket-status-resolved text-ticket-status-resolved-foreground",
  },
  {
    label: "Closed",
    sample: "bg-ticket-status-closed text-ticket-status-closed-foreground",
  },
];

const priorities = [
  { label: "Low", sample: "bg-priority-low text-priority-low-foreground" },
  {
    label: "Normal",
    sample: "bg-priority-normal text-priority-normal-foreground",
  },
  { label: "High", sample: "bg-priority-high text-priority-high-foreground" },
  {
    label: "Urgent",
    sample: "bg-priority-urgent text-priority-urgent-foreground",
  },
];

const typeScale = [
  { className: "text-xs", label: "text-xs · 12px" },
  { className: "text-sm", label: "text-sm · 14px" },
  { className: "text-base", label: "text-base · 16px" },
  { className: "text-lg", label: "text-lg · 18px" },
  { className: "text-xl", label: "text-xl · 20px" },
  { className: "text-2xl", label: "text-2xl · 24px" },
  { className: "text-3xl", label: "text-3xl · 30px" },
  { className: "text-4xl", label: "text-4xl · 36px" },
];

const spacingSteps = [
  { className: "w-1", label: "1" },
  { className: "w-2", label: "2" },
  { className: "w-3", label: "3" },
  { className: "w-4", label: "4" },
  { className: "w-6", label: "6" },
  { className: "w-8", label: "8" },
  { className: "w-12", label: "12" },
  { className: "w-16", label: "16" },
];

const radiusSteps = [
  "rounded-sm",
  "rounded-md",
  "rounded-lg",
  "rounded-xl",
  "rounded-2xl",
  "rounded-3xl",
];

const shadowSteps = [
  "shadow-xs",
  "shadow-sm",
  "shadow-md",
  "shadow-lg",
  "shadow-xl",
];

function Section({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
        <p className="max-w-prose text-muted-foreground">{description}</p>
      </div>
      {children}
    </section>
  );
}

function Subsection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4">
      <h3 className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">
        {title}
      </h3>
      {children}
    </div>
  );
}

function Swatch({ label, sample }: { label: string; sample: string }) {
  return (
    <div
      className={cn(
        "flex h-24 flex-col justify-between rounded-lg border border-border p-3 text-sm",
        sample,
      )}
    >
      <span className="text-base font-semibold">Aa</span>
      <span className="font-mono text-xs">{label}</span>
    </div>
  );
}

function SelectDemo({
  id,
  triggerClassName,
  disabled,
  invalid,
}: {
  id?: string;
  triggerClassName?: string;
  disabled?: boolean;
  invalid?: boolean;
}) {
  return (
    <Select items={statusItems} defaultValue="open" disabled={disabled}>
      <SelectTrigger
        id={id}
        aria-invalid={invalid ? true : undefined}
        className={cn("w-40", triggerClassName)}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          <SelectLabel>Ticket status</SelectLabel>
          {statusItems.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

function MatrixCell({
  children,
  note,
}: {
  children: ReactNode;
  note?: string;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-2 border-t border-border px-4 py-4">
      <div className="flex min-h-8 items-center">{children}</div>
      {note ? <p className="text-xs text-muted-foreground">{note}</p> : null}
    </div>
  );
}

export default function DesignPage() {
  if (process.env.NODE_ENV === "production") {
    notFound();
  }

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-16 px-6 py-16">
      <header className="flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <Badge variant="secondary">Internal</Badge>
          <span className="text-sm text-muted-foreground">Design system</span>
        </div>
        <h1 className="text-4xl font-semibold tracking-tight">
          Tcktr design system
        </h1>
        <p className="max-w-prose text-muted-foreground">
          Foundations, primitives and pinned state matrices for the application
          shell. Colour roles follow the shadcn semantic contract and extend it
          additively with ticket status and priority roles.
        </p>
        <div>
          <Link href="/" className={buttonVariants({ variant: "outline" })}>
            <ArrowLeftIcon data-icon="inline-start" />
            Back to home
          </Link>
        </div>
      </header>

      <Section
        id="foundations"
        title="Foundations"
        description="Colour, type, spacing, radius and elevation. Consume the semantic utilities only; raw palette values are not part of the contract."
      >
        <Subsection title="Colour roles">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {colourRoles.map((role) => (
              <Swatch key={role.name} label={role.name} sample={role.sample} />
            ))}
          </div>
        </Subsection>

        <Subsection title="Structural roles">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="flex h-24 flex-col justify-between rounded-lg border border-border bg-background p-3">
              <div className="h-8 w-full rounded-sm bg-border" />
              <span className="font-mono text-xs">border</span>
            </div>
            <div className="flex h-24 flex-col justify-between rounded-lg border border-border bg-background p-3">
              <div className="h-8 w-full rounded-sm bg-input" />
              <span className="font-mono text-xs">input</span>
            </div>
            <div className="flex h-24 flex-col justify-between rounded-lg border border-border bg-background p-3">
              <div className="h-8 w-full rounded-sm bg-background ring-2 ring-ring" />
              <span className="font-mono text-xs">ring</span>
            </div>
          </div>
        </Subsection>

        <Separator />

        <Subsection title="Ticket status roles">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {ticketStatuses.map((status) => (
              <Swatch
                key={status.label}
                label={status.label}
                sample={status.sample}
              />
            ))}
          </div>
        </Subsection>

        <Subsection title="Priority roles">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {priorities.map((priority) => (
              <Swatch
                key={priority.label}
                label={priority.label}
                sample={priority.sample}
              />
            ))}
          </div>
        </Subsection>

        <Separator />

        <Subsection title="Type scale">
          <div className="flex flex-col gap-3">
            {typeScale.map((step) => (
              <div
                key={step.className}
                className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-2"
              >
                <span className={step.className}>The quick brown fox</span>
                <span className="font-mono text-xs text-muted-foreground">
                  {step.label}
                </span>
              </div>
            ))}
          </div>
        </Subsection>

        <Subsection title="Weights">
          <div className="flex flex-wrap gap-6 text-lg">
            <span className="font-normal">font-normal</span>
            <span className="font-medium">font-medium</span>
            <span className="font-semibold">font-semibold</span>
            <span className="font-bold">font-bold</span>
          </div>
        </Subsection>

        <Subsection title="Spacing">
          <div className="flex flex-wrap items-end gap-4">
            {spacingSteps.map((step) => (
              <div key={step.label} className="flex flex-col gap-2">
                <div
                  className={cn("h-2 rounded-full bg-primary", step.className)}
                />
                <span className="font-mono text-xs text-muted-foreground">
                  {step.label}
                </span>
              </div>
            ))}
          </div>
        </Subsection>

        <Subsection title="Radius">
          <div className="flex flex-wrap gap-4">
            {radiusSteps.map((radius) => (
              <div key={radius} className="flex flex-col items-center gap-2">
                <div
                  className={cn(
                    "size-14 border border-border bg-muted",
                    radius,
                  )}
                />
                <span className="font-mono text-xs text-muted-foreground">
                  {radius}
                </span>
              </div>
            ))}
          </div>
        </Subsection>

        <Subsection title="Elevation">
          <div className="flex flex-wrap gap-4">
            {shadowSteps.map((shadow) => (
              <div key={shadow} className="flex flex-col items-center gap-2">
                <div
                  className={cn(
                    "size-16 rounded-lg bg-card ring-1 ring-border",
                    shadow,
                  )}
                />
                <span className="font-mono text-xs text-muted-foreground">
                  {shadow}
                </span>
              </div>
            ))}
          </div>
        </Subsection>
      </Section>

      <Separator />

      <Section
        id="components"
        title="Components"
        description="Primitives generated by the shadcn CLI. Composition follows each component's documented anatomy."
      >
        <Subsection title="Buttons">
          <div className="flex flex-wrap gap-2">
            <Button>Primary</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="outline">Outline</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="destructive">Destructive</Button>
            <Button variant="link">Link</Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="xs">Extra small</Button>
            <Button size="sm">Small</Button>
            <Button>Default</Button>
            <Button size="lg">Large</Button>
            <Button size="icon" aria-label="Create ticket">
              <PlusIcon />
            </Button>
            <Button>
              Create ticket
              <SendIcon data-icon="inline-end" />
            </Button>
            <Button variant="outline">
              <PlusIcon data-icon="inline-start" />
              New ticket
            </Button>
          </div>
        </Subsection>

        <Subsection title="Badges">
          <div className="flex flex-wrap gap-2">
            <Badge>Default</Badge>
            <Badge variant="secondary">Secondary</Badge>
            <Badge variant="outline">Outline</Badge>
            <Badge variant="destructive">Destructive</Badge>
          </div>
          <div className="flex flex-wrap gap-2">
            {ticketStatuses.map((status) => (
              <Badge key={status.label} className={status.sample}>
                {status.label}
              </Badge>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            {priorities.map((priority) => (
              <Badge key={priority.label} className={priority.sample}>
                {priority.label}
              </Badge>
            ))}
          </div>
        </Subsection>

        <Subsection title="Cards">
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Unable to export the monthly report</CardTitle>
                <CardDescription>
                  Ticket TKT-1042 · created 12 minutes ago
                </CardDescription>
                <CardAction>
                  <Badge className="bg-ticket-status-open text-ticket-status-open-foreground">
                    Open
                  </Badge>
                </CardAction>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <p className="text-muted-foreground">
                  The CSV download stops at roughly eighty per cent and then
                  resets. It happens on both browsers we tried.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge className="bg-priority-urgent text-priority-urgent-foreground">
                    Urgent
                  </Badge>
                  <Badge variant="outline">Billing</Badge>
                  <span className="text-xs text-muted-foreground">
                    Assigned to Alex
                  </span>
                </div>
              </CardContent>
              <CardFooter className="justify-between gap-2">
                <span className="text-xs text-muted-foreground">
                  Last reply 4 minutes ago
                </span>
                <Button size="sm" variant="outline">
                  View ticket
                </Button>
              </CardFooter>
            </Card>

            <Card size="sm">
              <CardHeader>
                <CardTitle>Queue summary</CardTitle>
                <CardDescription>Today across all channels</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-4">
                  <span>Open</span>
                  <span className="font-mono text-sm">12</span>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span>Waiting for customer</span>
                  <span className="font-mono text-sm">4</span>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span>Resolved today</span>
                  <span className="font-mono text-sm">27</span>
                </div>
              </CardContent>
              <CardFooter className="justify-end">
                <Button size="sm" variant="ghost">
                  Open inbox
                </Button>
              </CardFooter>
            </Card>
          </div>
        </Subsection>

        <Subsection title="Form controls">
          <Card className="max-w-xl">
            <CardHeader>
              <CardTitle>New ticket</CardTitle>
              <CardDescription>
                Capture the subject, a description and the initial status.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form className="flex flex-col gap-4">
                <div className="flex flex-col gap-2">
                  <Label htmlFor="subject">Subject</Label>
                  <Input
                    id="subject"
                    placeholder="Short summary of the issue"
                  />
                </div>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="description">Description</Label>
                  <Textarea
                    id="description"
                    placeholder="What happened, and what did you expect?"
                  />
                </div>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="status">Status</Label>
                  <SelectDemo id="status" triggerClassName="w-full" />
                </div>
              </form>
            </CardContent>
            <CardFooter className="justify-end gap-2">
              <Button variant="ghost" type="button">
                Cancel
              </Button>
              <Button type="button">
                <SendIcon data-icon="inline-start" />
                Create ticket
              </Button>
            </CardFooter>
          </Card>
        </Subsection>

        <Subsection title="Feedback">
          <div className="grid gap-4 lg:grid-cols-2">
            <Alert>
              <CheckCircle2Icon />
              <AlertTitle>Changes saved</AlertTitle>
              <AlertDescription>
                Your reply is queued and will be sent in the next minute.
              </AlertDescription>
            </Alert>
            <Alert variant="destructive">
              <InboxIcon />
              <AlertTitle>Could not reach the mailbox</AlertTitle>
              <AlertDescription>
                Inbound email is delayed. New tickets are still accepted.
              </AlertDescription>
            </Alert>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <span className="flex items-center gap-2 text-sm text-muted-foreground">
              <Spinner />
              Loading tickets
            </span>
            <Button disabled>
              <Spinner data-icon="inline-start" />
              Refreshing
            </Button>
            <ToastDemo />
          </div>
          <Card className="max-w-md">
            <CardHeader>
              <CardTitle>Loading tickets</CardTitle>
              <CardDescription>
                Placeholder rows while the query runs
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-2/3" />
            </CardContent>
          </Card>
        </Subsection>
      </Section>

      <Separator />

      <Section
        id="states"
        title="State matrices"
        description="Every interactive primitive pinned in each state. Hover, focus and loading are frozen with utility classes so the states can be reviewed side by side."
      >
        <div className="overflow-x-auto rounded-xl border border-border">
          <div className="grid min-w-[52rem] grid-cols-[7rem_1fr_1fr_1fr]">
            <div className="px-4 py-3 text-sm font-semibold">State</div>
            <div className="px-4 py-3 text-sm font-semibold">Button</div>
            <div className="px-4 py-3 text-sm font-semibold">Input</div>
            <div className="px-4 py-3 text-sm font-semibold">Select</div>

            <div className="border-t border-border px-4 py-4 text-sm font-medium">
              Default
            </div>
            <MatrixCell>
              <Button>Save changes</Button>
            </MatrixCell>
            <MatrixCell>
              <Input aria-label="Email" placeholder="name@example.com" />
            </MatrixCell>
            <MatrixCell>
              <SelectDemo />
            </MatrixCell>

            <div className="border-t border-border px-4 py-4 text-sm font-medium">
              Hover
            </div>
            <MatrixCell note="Pinned hover tint">
              <Button className="bg-primary/80">Save changes</Button>
            </MatrixCell>
            <MatrixCell note="No hover treatment">
              <Input aria-label="Email" placeholder="name@example.com" />
            </MatrixCell>
            <MatrixCell note="No hover treatment">
              <SelectDemo />
            </MatrixCell>

            <div className="border-t border-border px-4 py-4 text-sm font-medium">
              Focus-visible
            </div>
            <MatrixCell note="Pinned focus ring">
              <Button className="border-ring ring-3 ring-ring/50">
                Save changes
              </Button>
            </MatrixCell>
            <MatrixCell note="Pinned focus ring">
              <Input
                aria-label="Email"
                placeholder="name@example.com"
                className="border-ring ring-3 ring-ring/50"
              />
            </MatrixCell>
            <MatrixCell note="Pinned focus ring">
              <SelectDemo triggerClassName="border-ring ring-3 ring-ring/50" />
            </MatrixCell>

            <div className="border-t border-border px-4 py-4 text-sm font-medium">
              Disabled
            </div>
            <MatrixCell>
              <Button disabled>Save changes</Button>
            </MatrixCell>
            <MatrixCell>
              <Input
                aria-label="Email"
                disabled
                defaultValue="name@example.com"
              />
            </MatrixCell>
            <MatrixCell>
              <SelectDemo disabled />
            </MatrixCell>

            <div className="border-t border-border px-4 py-4 text-sm font-medium">
              Invalid
            </div>
            <MatrixCell note="aria-invalid">
              <Button aria-invalid>Save changes</Button>
            </MatrixCell>
            <MatrixCell note="aria-invalid">
              <Input
                aria-label="Email"
                aria-invalid
                defaultValue="not-an-email"
              />
            </MatrixCell>
            <MatrixCell note="aria-invalid">
              <SelectDemo invalid />
            </MatrixCell>

            <div className="border-t border-border px-4 py-4 text-sm font-medium">
              Loading
            </div>
            <MatrixCell note="Spinner and disabled">
              <Button disabled>
                <Spinner data-icon="inline-start" />
                Saving…
              </Button>
            </MatrixCell>
            <MatrixCell note="Skeleton replaces the field">
              <Skeleton aria-hidden="true" className="h-8 w-full" />
            </MatrixCell>
            <MatrixCell note="Skeleton replaces the field">
              <Skeleton aria-hidden="true" className="h-8 w-full" />
            </MatrixCell>
          </div>
        </div>
      </Section>

      <Separator />

      <Section
        id="edge-cases"
        title="Edge cases"
        description="Long content, truncation and empty data. These are the states that break layouts after launch."
      >
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="line-clamp-2">
                Billing export fails after the retry counter reaches its limit
                and the downstream archive rejects the second attempt
              </CardTitle>
              <CardDescription>
                A deliberately long title, clamped to two lines.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <div className="flex max-w-full flex-wrap items-center gap-2">
                <Badge className="max-w-48 bg-ticket-status-waiting-for-customer text-ticket-status-waiting-for-customer-foreground">
                  <span className="truncate">
                    Waiting for customer · billing escalation
                  </span>
                </Badge>
                <Badge
                  variant="outline"
                  className="max-w-40"
                  title="A very long tag name"
                >
                  <span className="truncate">
                    enterprise-onboarding-and-migration
                  </span>
                </Badge>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button className="max-w-72 overflow-hidden" variant="outline">
                  <span className="truncate">
                    Reassign to the billing escalation queue
                  </span>
                </Button>
                <Button size="icon" aria-label="Add a tag">
                  <PlusIcon />
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Search results</CardTitle>
              <CardDescription>
                No ticket matches “refund policy”.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Empty className="border">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <SearchIcon />
                  </EmptyMedia>
                  <EmptyTitle>No matching tickets</EmptyTitle>
                  <EmptyDescription>
                    Try a different subject, ticket number or customer email
                    address.
                  </EmptyDescription>
                </EmptyHeader>
                <EmptyContent>
                  <Button size="sm" variant="outline">
                    Clear filters
                  </Button>
                </EmptyContent>
              </Empty>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Recently resolved</CardTitle>
            <CardDescription>Last seven days</CardDescription>
          </CardHeader>
          <CardContent>
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <CheckCircle2Icon />
                </EmptyMedia>
                <EmptyTitle>Nothing resolved yet</EmptyTitle>
                <EmptyDescription>
                  Resolved tickets will appear here once the queue is cleared.
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button size="sm" variant="outline">
                  View all tickets
                </Button>
              </EmptyContent>
            </Empty>
          </CardContent>
        </Card>
      </Section>
    </main>
  );
}
