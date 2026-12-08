import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import {
  ArrowUp,
  CircleDashed,
  CircleDot,
  Clock3,
  Info,
  Mail,
  Minus,
  MoreHorizontal,
  ShieldOff,
  StickyNote,
  TriangleAlert,
  UserCog,
  UserPlus,
} from "lucide-react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

const CAP = "text-[13px] leading-5 text-muted-foreground";
const UI = "text-base leading-6";

/* Atlas status and priority vocabulary: label, glyph and dot together. */
const STATUS = {
  open: { label: "Open", glyph: CircleDot, dot: "bg-status-open" },
  in_progress: {
    label: "In progress",
    glyph: CircleDashed,
    dot: "bg-status-in-progress",
  },
  waiting_for_customer: {
    label: "Waiting for customer",
    glyph: Clock3,
    dot: "border-[1.5px] border-status-waiting-for-customer bg-transparent",
  },
} as const;

const PRIORITY = {
  high: { label: "High", glyph: ArrowUp },
  normal: { label: "Normal", glyph: Minus },
  urgent: { label: "Urgent", glyph: TriangleAlert },
} as const;

type StatusId = keyof typeof STATUS;
type PriorityId = keyof typeof PRIORITY;

function StatusBadge({ status }: { status: StatusId }) {
  const { label, glyph: Glyph, dot } = STATUS[status];

  return (
    <Badge variant="secondary" className="gap-1.5">
      <span
        aria-hidden="true"
        className={`size-1.5 shrink-0 rounded-full ${dot}`}
      />
      <Glyph
        aria-hidden="true"
        strokeWidth={1.5}
        className="size-3.5 shrink-0 text-muted-foreground"
      />
      <span>{label}</span>
    </Badge>
  );
}

function PriorityIndicator({ priority }: { priority: PriorityId }) {
  const { label, glyph: Glyph } = PRIORITY[priority];

  return (
    <span className="inline-flex items-center gap-1.5 text-[13px] leading-5 whitespace-nowrap">
      {priority === "urgent" ? (
        <span
          aria-hidden="true"
          className="size-1.5 shrink-0 rounded-full bg-priority-urgent"
        />
      ) : null}
      <Glyph
        aria-hidden="true"
        strokeWidth={1.5}
        className="size-3.5 shrink-0 text-muted-foreground"
      />
      <span>{label}</span>
    </span>
  );
}

function Section({
  title,
  note,
  children,
}: {
  title: string;
  note: string;
  children: ReactNode;
}) {
  return (
    <section className="border-t border-border pt-8 first:border-t-0 first:pt-0">
      <h3 className="text-[22px] leading-[30px] font-semibold text-foreground">
        {title}
      </h3>
      <p className={`mt-2 max-w-[72ch] ${CAP}`}>{note}</p>
      <div className="mt-5">{children}</div>
    </section>
  );
}

const Surface = ({ children }: { children: ReactNode }) => (
  <div className="rounded-xl border border-border bg-card p-4">{children}</div>
);

const outline = (label: string) => <Button variant="outline">{label}</Button>;
const danger = (label: string) => (
  <Button variant="destructive">{label}</Button>
);

/* ------------------------------------------------------------------------- */

type TicketRow = [string, string, StatusId, PriorityId, string];

const TICKETS: TicketRow[] = [
  ["TCK-1042", "Export fails at 80%", "in_progress", "high", "12 minutes ago"],
  [
    "TCK-1041",
    "Invoice INV-2291 shows the wrong tax total",
    "waiting_for_customer",
    "normal",
    "2 hours ago",
  ],
  [
    "TCK-1039",
    "Two-factor codes arrive after they expire",
    "open",
    "urgent",
    "Yesterday",
  ],
];

function TicketTable() {
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            {["Key", "Subject", "Status", "Priority", "Updated"].map(
              (head, index) => (
                <TableHead
                  key={head}
                  className={index === 4 ? "text-right" : undefined}
                >
                  {head}
                </TableHead>
              ),
            )}
          </TableRow>
        </TableHeader>
        <TableBody>
          {TICKETS.map(([key, subject, status, priority, updated]) => (
            <TableRow key={key}>
              <TableCell className={`tabular-nums ${CAP}`}>{key}</TableCell>
              <TableCell className="font-medium">{subject}</TableCell>
              <TableCell>
                <StatusBadge status={status} />
              </TableCell>
              <TableCell>
                <PriorityIndicator priority={priority} />
              </TableCell>
              <TableCell className="text-right">
                <time className={CAP}>{updated}</time>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function Overlays() {
  return (
    <Surface>
      <div className="flex flex-wrap items-center gap-2">
        <Dialog>
          <DialogTrigger render={outline("Change status")} />
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Change status</DialogTitle>
              <DialogDescription>
                Moving TCK-1042 out of In progress notifies the requester and
                the assignee. The conversation and its history are kept.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <DialogClose render={outline("Cancel")} />
              <Button>Save</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <AlertDialog>
          <AlertDialogTrigger render={danger("Suspend member")} />
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Suspend Ruth Adeyemi?</AlertDialogTitle>
              <AlertDialogDescription>
                Access ends immediately. Her tickets become unassigned.
                Messages, history and the audit trail remain in the
                organisation.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction variant="destructive">
                Suspend
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <Sheet>
          <SheetTrigger render={outline("Filters")} />
          <SheetContent>
            <SheetHeader>
              <SheetTitle>Filters</SheetTitle>
              <SheetDescription>
                Narrow this queue by status, assignee and ownership.
              </SheetDescription>
            </SheetHeader>
            {(
              [
                ["np-status", "Status", "Open"],
                ["np-assignee", "Assignee", "Priya Nair"],
              ] as const
            ).map(([id, label, value]) => (
              <div key={id} className="flex flex-col gap-1.5">
                <Label htmlFor={id}>{label}</Label>
                <Input id={id} defaultValue={value} />
              </div>
            ))}
            <Label className={UI}>
              <Checkbox defaultChecked />
              Only tickets assigned to me
            </Label>
            <SheetFooter>
              <Button>Apply</Button>
            </SheetFooter>
          </SheetContent>
        </Sheet>

        <Popover>
          <PopoverTrigger render={outline("Filter")} />
          <PopoverContent className="w-64 p-3" align="start">
            <PopoverHeader>
              <PopoverTitle>Filter by status</PopoverTitle>
              <PopoverDescription>
                Choose one or more states.
              </PopoverDescription>
            </PopoverHeader>
            {(
              [
                ["np-pop-open", "Open", true],
                ["np-pop-waiting", "Waiting for customer", false],
              ] as const
            ).map(([id, label, checked]) => (
              <div key={id} className="flex items-center gap-2.5">
                <Checkbox id={id} defaultChecked={checked} />
                <Label htmlFor={id} className={CAP}>
                  {label}
                </Label>
              </div>
            ))}
            <Button size="sm">Apply filters</Button>
          </PopoverContent>
        </Popover>

        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="outline"
                  size="icon"
                  aria-label="What history records"
                />
              }
            >
              <Info aria-hidden="true" />
            </TooltipTrigger>
            <TooltipContent>
              Every status change is kept in History
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      </div>
    </Surface>
  );
}

const MENU_ITEMS = [
  [UserPlus, "Assign to me"],
  [ArrowUp, "Change priority"],
  [StickyNote, "Add internal note"],
] as const;

function Menus() {
  return (
    <Surface>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="outline" />}>
          <MoreHorizontal aria-hidden="true" />
          Ticket actions
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-52" align="start">
          {MENU_ITEMS.map(([Icon, label]) => (
            <DropdownMenuItem key={label}>
              <Icon aria-hidden="true" />
              {label}
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive">
            <ShieldOff aria-hidden="true" />
            Suspend member
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </Surface>
  );
}

const TABS = [
  [
    "conversation",
    "Conversation",
    "Three public replies since the ticket opened.",
  ],
  ["notes", "Internal notes", "One internal note, visible to staff only."],
  [
    "history",
    "History",
    "Status moved from Open to In progress 12 minutes ago.",
  ],
] as const;

function TabPanels() {
  return (
    <Surface>
      <Tabs defaultValue="conversation" className="w-full">
        <TabsList className="w-full">
          {TABS.map(([value, label]) => (
            <TabsTrigger key={value} value={value} className="px-2 text-[13px]">
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
        {TABS.map(([value, , panel]) => (
          <TabsContent key={value} value={value} className={`px-1 pt-3 ${CAP}`}>
            {panel}
          </TabsContent>
        ))}
      </Tabs>
    </Surface>
  );
}

const PRIORITIES = [
  ["low", "Low"],
  ["normal", "Normal"],
  ["urgent", "Urgent"],
] as const;

function Selection() {
  return (
    <div className="grid gap-6 rounded-xl border border-border bg-card p-4 sm:grid-cols-2 lg:grid-cols-3">
      <div>
        <h3 className={CAP}>Checkbox</h3>
        <div className="mt-3 flex items-start gap-2.5">
          <Checkbox id="np-own" defaultChecked className="mt-0.5" />
          <Label htmlFor="np-own" className={UI}>
            Only tickets assigned to me
          </Label>
        </div>
      </div>
      <div>
        <h3 className={CAP}>Priority</h3>
        <RadioGroup
          defaultValue="normal"
          aria-label="Priority"
          className="mt-3 gap-2.5"
        >
          {PRIORITIES.map(([value, label]) => (
            <div key={value} className="flex items-center gap-2.5">
              <RadioGroupItem id={`np-${value}`} value={value} />
              <Label htmlFor={`np-${value}`} className={UI}>
                {label}
              </Label>
            </div>
          ))}
        </RadioGroup>
      </div>
      <div>
        <h3 className={CAP}>Notifications</h3>
        <Label className={`mt-3 ${UI}`}>
          <Switch defaultChecked />
          Email notifications
        </Label>
      </div>
    </div>
  );
}

function Identity() {
  return (
    <Surface>
      <div className="flex items-center gap-3">
        <Avatar size="lg">
          <AvatarFallback>PN</AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <p className={`font-medium ${UI}`}>Priya Nair</p>
          <p className={CAP}>Agent</p>
        </div>
      </div>
      <div className="mt-4 border-t border-border pt-4">
        <Breadcrumb>
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbLink href="#extended">Organisation</BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbLink href="#extended">Tickets</BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>TCK-1042</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
      </div>
    </Surface>
  );
}

function Pages() {
  return (
    <Surface>
      <Pagination className="justify-start">
        <PaginationContent>
          <PaginationItem>
            <PaginationPrevious href="#extended" />
          </PaginationItem>
          {[1, 2, 3].map((page) => (
            <PaginationItem key={page}>
              <PaginationLink href="#extended" isActive={page === 2}>
                {page}
              </PaginationLink>
            </PaginationItem>
          ))}
          <PaginationItem>
            <PaginationNext href="#extended" />
          </PaginationItem>
        </PaginationContent>
      </Pagination>
    </Surface>
  );
}

const RANGES = [
  ["day", "Day"],
  ["week", "Week"],
  ["month", "Month"],
] as const;

function Segments() {
  return (
    <Surface>
      <ToggleGroup defaultValue={["day"]} aria-label="Reporting range">
        {RANGES.map(([value, label]) => (
          <ToggleGroupItem key={value} value={value}>
            {label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </Surface>
  );
}

const AUDIT: Array<[LucideIcon, string, string]> = [
  [ArrowUp, "Maya moved TCK-1042 to In progress", "12 minutes ago"],
  [UserPlus, "Priya assigned TCK-1042 to herself", "18 minutes ago"],
  [StickyNote, "Daniel added a note to TCK-1041", "41 minutes ago"],
  [Mail, "Maya invited nadia@northwindsupply", "2 hours ago"],
  [UserCog, "Priya changed Tom Becker's role", "Yesterday"],
];

function AuditList() {
  return (
    <ScrollArea className="h-40 rounded-xl border border-border bg-card">
      <ul className="divide-y divide-border">
        {AUDIT.map(([Icon, text, at]) => (
          <li key={text} className="flex gap-3 p-3">
            <span
              aria-hidden="true"
              className="mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"
            >
              <Icon strokeWidth={1.5} className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] leading-5">{text}</p>
              <time className={CAP}>{at}</time>
            </div>
          </li>
        ))}
      </ul>
    </ScrollArea>
  );
}

export function NewPrimitives() {
  return (
    <div className="space-y-10">
      <Section title="Data table" note="One row per ticket, one vocabulary.">
        <TicketTable />
      </Section>
      <Section title="Overlays" note="Five overlays on the card surface.">
        <Overlays />
      </Section>
      <Section title="Menus" note="Actions kept apart from suspension.">
        <Menus />
      </Section>
      <Section title="Tabs" note="Three ticket views, one underline.">
        <TabPanels />
      </Section>
      <Section title="Selection" note="One shape, one focus ring.">
        <Selection />
      </Section>
      <Section title="Identity" note="Initials, a name, the record path.">
        <Identity />
      </Section>
      <Section title="Pagination" note="Page two is current, the rest ghost.">
        <Pages />
      </Section>
      <Section title="Toggle group" note="A segmented range, Day selected.">
        <Segments />
      </Section>
      <Section title="Scroll area" note="A 160px window over the audit log.">
        <AuditList />
      </Section>
    </div>
  );
}
