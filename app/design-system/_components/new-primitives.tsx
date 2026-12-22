import type { ReactNode } from "react";
import { cn } from "cn";
import type { LucideIcon } from "lucide-react";
import {
  ArrowUp,
  Info,
  Mail,
  MoreHorizontal,
  ShieldOff,
  StickyNote,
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

import {
  PRIORITIES,
  PRIORITY_LABELS,
  tickets,
} from "@/app/design-system/_data/content";
import { CAP, PriorityIndicator, StatusBadge } from "./vocabulary";

const UI = "text-base leading-6";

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
      <p className={cn("mt-2 max-w-[72ch]", CAP)}>{note}</p>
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
                  className={index === 4 ? "text-end" : undefined}
                >
                  {head}
                </TableHead>
              ),
            )}
          </TableRow>
        </TableHeader>
        <TableBody>
          {tickets.slice(0, 3).map((ticket) => (
            <TableRow key={ticket.key}>
              <TableCell className={cn("tabular-nums", CAP)}>
                {ticket.key}
              </TableCell>
              <TableCell className="font-medium">{ticket.subject}</TableCell>
              <TableCell>
                <StatusBadge status={ticket.status} />
              </TableCell>
              <TableCell>
                <PriorityIndicator priority={ticket.priority} />
              </TableCell>
              <TableCell className="text-end">
                <time dateTime={ticket.updatedAtIso} className={CAP}>
                  {ticket.updatedAt}
                </time>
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
          <DialogContent closeLabel="Close">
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
          <SheetContent closeLabel="Close">
            <SheetHeader>
              <SheetTitle>Filters</SheetTitle>
              <SheetDescription>
                Narrow this queue by status, assignee and ownership.
              </SheetDescription>
            </SheetHeader>
            {(
              [
                ["np-status", "Status", "Open"],
                ["np-assignee", "Assignee", "Emma Nair"],
              ] as const
            ).map(([id, label, value]) => (
              <div key={id} className="flex flex-col gap-1.5">
                <Label htmlFor={id}>{label}</Label>
                <Input id={id} defaultValue={value} />
              </div>
            ))}
            <div className="flex items-center gap-2">
              <Checkbox id="np-sheet-own" defaultChecked />
              <Label htmlFor="np-sheet-own" className={UI}>
                Only tickets assigned to me
              </Label>
            </div>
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
  { icon: UserPlus, label: "Assign to me" },
  { icon: ArrowUp, label: "Change priority" },
  { icon: StickyNote, label: "Add internal note" },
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
          {MENU_ITEMS.map(({ icon: Icon, label }) => (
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
  {
    value: "conversation",
    label: "Conversation",
    panel: "Three public replies since the ticket opened.",
  },
  {
    value: "notes",
    label: "Internal notes",
    panel: "One internal note, visible to staff only.",
  },
  {
    value: "history",
    label: "History",
    panel: "Status moved from Open to In progress 12 minutes ago.",
  },
] as const;

function TabPanels() {
  return (
    <Surface>
      <Tabs defaultValue="conversation" className="w-full">
        <TabsList className="w-full">
          {TABS.map(({ value, label }) => (
            <TabsTrigger key={value} value={value} className="px-2 text-[13px]">
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
        {TABS.map(({ value, panel }) => (
          <TabsContent
            key={value}
            value={value}
            className={cn("px-1 pt-3", CAP)}
          >
            {panel}
          </TabsContent>
        ))}
      </Tabs>
    </Surface>
  );
}

function Selection() {
  return (
    <div className="grid gap-6 rounded-xl border border-border bg-card p-4 sm:grid-cols-2 lg:grid-cols-3">
      <div>
        <h4 className={CAP}>Checkbox</h4>
        <div className="mt-3 flex items-start gap-2.5">
          <Checkbox id="np-own" defaultChecked className="mt-0.5" />
          <Label htmlFor="np-own" className={UI}>
            Only tickets assigned to me
          </Label>
        </div>
      </div>
      <div>
        <h4 className={CAP}>Priority</h4>
        <RadioGroup
          defaultValue="normal"
          aria-label="Priority"
          className="mt-3 gap-2.5"
        >
          {PRIORITIES.map((value) => (
            <div key={value} className="flex items-center gap-2.5">
              <RadioGroupItem id={`np-${value}`} value={value} />
              <Label htmlFor={`np-${value}`} className={UI}>
                {PRIORITY_LABELS[value]}
              </Label>
            </div>
          ))}
        </RadioGroup>
      </div>
      <div>
        <h4 className={CAP}>Notifications</h4>
        <div className="mt-3 flex items-center gap-2">
          <Switch id="np-email" defaultChecked />
          <Label htmlFor="np-email" className={UI}>
            Email notifications
          </Label>
        </div>
      </div>
    </div>
  );
}

function Identity() {
  return (
    <Surface>
      <div className="flex items-center gap-3">
        <Avatar size="lg">
          <AvatarFallback>EH</AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <p className={`font-medium ${UI}`}>Emma Nair</p>
          <p className={CAP}>Agent</p>
        </div>
      </div>
      <div className="mt-4 border-t border-border pt-4">
        <Breadcrumb label="breadcrumb">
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
      <Pagination label="pagination" className="justify-start">
        <PaginationContent>
          <PaginationItem>
            <PaginationPrevious
              href="#extended"
              text="Previous"
              label="Go to previous page"
            />
          </PaginationItem>
          {[1, 2, 3].map((page) => (
            <PaginationItem key={page}>
              <PaginationLink href="#extended" isActive={page === 2}>
                {page}
              </PaginationLink>
            </PaginationItem>
          ))}
          <PaginationItem>
            <PaginationNext
              href="#extended"
              text="Next"
              label="Go to next page"
            />
          </PaginationItem>
        </PaginationContent>
      </Pagination>
    </Surface>
  );
}

const RANGES = [
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
] as const;

function Segments() {
  return (
    <Surface>
      <ToggleGroup defaultValue={["day"]} aria-label="Reporting range">
        {RANGES.map(({ value, label }) => (
          <ToggleGroupItem key={value} value={value}>
            {label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </Surface>
  );
}

const AUDIT: Array<{ icon: LucideIcon; text: string; at: string }> = [
  {
    icon: ArrowUp,
    text: "Maya moved TCK-1042 to In progress",
    at: "12 minutes ago",
  },
  {
    icon: UserPlus,
    text: "Emma assigned TCK-1042 to herself",
    at: "18 minutes ago",
  },
  {
    icon: StickyNote,
    text: "Daniel added a note to TCK-1041",
    at: "41 minutes ago",
  },
  {
    icon: Mail,
    text: "Maya invited nadia@northwindsupply",
    at: "2 hours ago",
  },
  { icon: UserCog, text: "Emma changed Tom Becker's role", at: "Yesterday" },
];

function AuditList() {
  return (
    <ScrollArea className="h-40 rounded-xl border border-border bg-card">
      <ul className="divide-y divide-border">
        {AUDIT.map(({ icon: Icon, text, at }) => (
          <li key={text} className="flex gap-3 p-3">
            <span
              aria-hidden="true"
              className="mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"
            >
              <Icon strokeWidth={1.5} className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] leading-5">{text}</p>
              <span className={CAP}>{at}</span>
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
