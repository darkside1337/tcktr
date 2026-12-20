import { cn } from "cn";
import { Bell, Lock, MoreHorizontal, Plus, Search, X } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";

import { STATUSES, STATUS_LABELS } from "@/app/design-system/_data/content";
import { ValidationDemo } from "@/app/design-system/_components/validation-demo";
import {
  CAP,
  FOCUS_RING,
  PANEL,
  Subhead,
} from "@/app/design-system/_components/vocabulary";
import {
  Checkbox,
  Field,
  Initials,
  Section,
  SelectControl,
  UsageSnippet,
} from "./shared";

const BUTTON_VARIANTS = [
  { variant: "default", label: "Primary" },
  { variant: "outline", label: "Outline" },
  { variant: "secondary", label: "Secondary" },
  { variant: "ghost", label: "Ghost" },
  { variant: "destructive", label: "Destructive" },
  { variant: "link", label: "Link" },
] as const;

const BUTTON_SIZES = ["xs", "sm", "default", "lg"] as const;

const STATUS_ITEMS = STATUSES.map((status) => ({
  value: status,
  label: STATUS_LABELS[status],
}));

export function Controls() {
  return (
    <Section
      id="controls"
      title="Controls"
      description="Composed from the product primitives. Every live control carries a visible :focus-visible outline; nothing here reimplements the base behaviour."
    >
      <div className="space-y-8">
        <div>
          <Subhead note="6 variants × 4 sizes, plus icon sizes">Button</Subhead>
          <div className="overflow-x-auto rounded-xl border border-border bg-card">
            <Table className="min-w-[560px] text-start">
              <TableCaption className="sr-only">
                Button variants and sizes
              </TableCaption>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="px-3 py-2">Variant</TableHead>
                  {BUTTON_SIZES.map((size) => (
                    <TableHead key={size} className="px-3 py-2">
                      {size}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {BUTTON_VARIANTS.map((row) => (
                  <TableRow
                    key={row.variant}
                    className="last:border-b-0 hover:bg-transparent"
                  >
                    <TableHead
                      scope="row"
                      className="whitespace-nowrap px-3 py-3 text-foreground"
                    >
                      {row.label}
                    </TableHead>
                    {BUTTON_SIZES.map((size) => (
                      <TableCell key={size} className="px-3 py-3">
                        <Button
                          variant={row.variant}
                          size={size}
                          className={
                            row.variant === "link" ? "text-ring" : undefined
                          }
                        >
                          {row.variant === "link" ? "View ticket" : "Save"}
                        </Button>
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className={CAP}>Icon sizes</span>
            <Button variant="ghost" size="icon-xs" aria-label="Add a tag">
              <Plus aria-hidden="true" className="size-3" />
            </Button>
            <Button variant="ghost" size="icon-sm" aria-label="Search">
              <Search aria-hidden="true" className="size-3.5" />
            </Button>
            <Button variant="ghost" size="icon" aria-label="Notifications">
              <Bell aria-hidden="true" className="size-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon-lg"
              aria-label="More ticket actions"
            >
              <MoreHorizontal aria-hidden="true" className="size-4" />
            </Button>
            <span className={CAP}>Icon buttons are always labelled.</span>
          </div>
          <div className="mt-4">
            <UsageSnippet
              title="Button"
              code={`<Button variant="outline" size="sm">\n  Save changes\n</Button>`}
              note="variant and size are the only style props; everything else is a native button attribute."
            />
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-border bg-card p-4 sm:p-5">
            <Subhead note="16px values, 36px high">Fields</Subhead>
            <div className="space-y-4">
              <Field
                id="design-assignee"
                label="Assignee"
                hint="4 eligible staff"
                required
              >
                {(aria) => (
                  <Input
                    {...aria}
                    defaultValue="Emma Hartley"
                    className="text-base"
                  />
                )}
              </Field>
              <Field
                id="design-invite"
                label="Invite by email"
                error="Add a complete email address."
                required
              >
                {(aria) => (
                  <Input
                    {...aria}
                    defaultValue="nadia@northwindsupply"
                    className="text-base"
                  />
                )}
              </Field>
              <SelectControl
                id="design-status"
                label="Status"
                items={STATUS_ITEMS}
                defaultValue="in_progress"
              />
              <Field id="design-note" label="Internal note" hint="Staff only">
                {(aria) => (
                  <Textarea
                    {...aria}
                    placeholder="Add context for the team…"
                    className="text-base"
                  />
                )}
              </Field>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-card p-4 sm:p-5">
            <Subhead note="Neutral chips, never tinted surfaces">Chips</Subhead>
            <div className="flex flex-wrap items-center gap-2">
              <Badge>Default</Badge>
              <Badge variant="outline">Outline</Badge>
              <Badge variant="destructive">Destructive</Badge>
              <Badge variant="ghost">Ghost</Badge>
              <Badge variant="secondary" className="gap-1.5">
                <Lock aria-hidden="true" strokeWidth={1.5} className="size-3" />
                Staff only
              </Badge>
              <Badge variant="outline" className="gap-1 overflow-visible pe-1">
                Priority: Urgent
                <button
                  type="button"
                  aria-label="Remove filter Priority: Urgent"
                  className={cn(
                    "inline-flex size-6 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground",
                    FOCUS_RING,
                  )}
                >
                  <X aria-hidden="true" className="size-3" />
                </button>
              </Badge>
            </div>

            <Separator className="my-5" />

            <p className={cn(CAP, "font-medium")}>Avatar · initials only</p>
            <div className="mt-2 flex items-center gap-3">
              <Initials initials="MO" size="sm" />
              <Initials initials="EH" size="default" />
              <Initials initials="EF" size="lg" />
              <span className={CAP}>A name always sits beside it.</span>
            </div>

            <Separator className="my-5" />

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <p className={cn(CAP, "font-medium")}>Skeleton</p>
                <div className="mt-2 space-y-2">
                  <Skeleton className="h-3 w-24" />
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-2/3" />
                </div>
              </div>
              <div>
                <p className={cn(CAP, "font-medium")}>Spinner</p>
                <div className={cn(CAP, "mt-2 flex items-center gap-2")}>
                  <Spinner aria-hidden="true" />
                  Loading tickets
                </div>
                <div className="mt-3">
                  <Button size="sm" disabled>
                    <Spinner
                      aria-hidden="true"
                      className="size-3.5 border-primary-foreground/50 border-t-primary-foreground"
                    />
                    Sending
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div>
          <UsageSnippet
            title="Field + Input"
            code={`<Field id="assignee" label="Assignee" hint="4 eligible staff" required>\n  {(aria) => <Input {...aria} defaultValue="Emma Hartley" />}\n</Field>`}
            note="Field wires id, required, aria-invalid and aria-describedby; the control spreads them."
          />
        </div>

        <div>
          <Subhead note="A real input, a real check, a real label">
            Checkbox
          </Subhead>
          <div className="space-y-3 rounded-xl border border-border bg-card p-4 sm:p-5">
            <Checkbox
              id="design-check-1"
              label="Email me when a ticket is assigned"
              defaultChecked
            />
            <Checkbox
              id="design-check-2"
              label="Include internal notes in the digest"
            />
            <Checkbox
              id="design-check-3"
              label="Send a copy to the requester"
              disabled
            />
          </div>
        </div>

        <div>
          <Subhead note="Submit empty, then fix each field">Validation</Subhead>
          <div className={cn(PANEL, "p-4 sm:p-5")}>
            <ValidationDemo />
          </div>
        </div>
      </div>
    </Section>
  );
}
