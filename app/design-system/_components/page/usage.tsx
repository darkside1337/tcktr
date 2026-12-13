import { Section, UsageSnippet } from "./shared";

const SNIPPETS: Array<{ title: string; code: string; note?: string }> = [
  {
    title: "Button",
    code: `import { Button } from "@/components/ui/button";

<Button variant="outline" size="sm">
  Save draft
</Button>

<Button disabled aria-busy="true">
  Sending...
</Button>`,
    note: "Six variants, four text sizes and four icon sizes. One primary action per view.",
  },
  {
    title: "Input + Field",
    code: `import { Input } from "@/components/ui/input";
import { Field } from "@/app/design-system/_components/page/shared";

<Field id="email" label="Email" error={error} required>
  {(aria) => <Input type="email" autoComplete="email" {...aria} />}
</Field>`,
    note: "Field owns the label, hint and error, and wires aria-describedby and aria-invalid.",
  },
  {
    title: "Select",
    code: `import {
  Select, SelectContent, SelectItem,
  SelectTrigger, SelectValue,
} from "@/components/ui/select";

<Select
  items={[
    { value: "open", label: "Open" },
    { value: "resolved", label: "Resolved" },
  ]}
  defaultValue="open"
>
  <SelectTrigger aria-label="Status" className="w-40">
    <SelectValue />
  </SelectTrigger>
  <SelectContent>
    <SelectItem value="open">Open</SelectItem>
    <SelectItem value="resolved">Resolved</SelectItem>
  </SelectContent>
</Select>`,
  },
  {
    title: "Badge / StatusBadge",
    code: `import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/app/design-system/_components/vocabulary";

<Badge variant="secondary">Internal note</Badge>

<StatusBadge status="waiting_for_customer" />
<StatusBadge status="waiting_for_customer" customer />`,
    note: "customer switches to the customer-facing wording; the internal waiting vocabulary never leaks.",
  },
  {
    title: "PriorityIndicator",
    code: `import { PriorityIndicator } from "@/app/design-system/_components/vocabulary";

<PriorityIndicator priority="urgent" />
<PriorityIndicator priority="normal" />`,
    note: "Direction glyph plus colour plus label. Urgent adds a dot.",
  },
  {
    title: "Table",
    code: `import {
  Table, TableBody, TableCell, TableHead,
  TableHeader, TableRow,
} from "@/components/ui/table";

<Table>
  <TableHeader>
    <TableRow><TableHead>Ticket</TableHead></TableRow>
  </TableHeader>
  <TableBody>
    {tickets.map((ticket) => (
      <TableRow key={ticket.id}>
        <TableCell>{ticket.key}</TableCell>
      </TableRow>
    ))}
  </TableBody>
</Table>`,
    note: "The container scrolls horizontally; rows are 56px with a hairline.",
  },
  {
    title: "Dialog",
    code: `import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription,
  DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";

<Dialog>
  <DialogTrigger render={<Button variant="outline" />}>Close</DialogTrigger>
  <DialogContent>
    <DialogHeader>
      <DialogTitle>Close this ticket?</DialogTitle>
      <DialogDescription>The customer keeps read access.</DialogDescription>
    </DialogHeader>
  </DialogContent>
</Dialog>`,
    note: "The trigger takes render, like every Base UI part; the title is never omitted.",
  },
];

export function Usage() {
  return (
    <Section
      id="usage"
      title="Usage"
      description="The core primitives at their real call sites. Props are the ones the components accept today, not an idealised API."
    >
      <div className="grid gap-4 lg:grid-cols-2">
        {SNIPPETS.map((snippet) => (
          <UsageSnippet
            key={snippet.title}
            title={snippet.title}
            code={snippet.code}
            note={snippet.note}
          />
        ))}
      </div>
    </Section>
  );
}
