import { cn } from "cn";

import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

import { CAP } from "@/app/design-system/_components/vocabulary";
import { Code, Section } from "./shared";

const RETIRED = [
  {
    alias: "bg-surface",
    instead: "bg-card",
    why: "Compatibility alias: --surface maps to --card. Card is the paper surface.",
  },
  {
    alias: "border-control",
    instead: "border-input",
    why: "Compatibility alias: --control maps to --input. Input is the targetable boundary; border-border is only a divider.",
  },
  {
    alias: "local focusRing constant",
    instead: "FOCUS_RING",
    why: "One ring: 2px outline, 2px offset, outline-ring. Local copies drift.",
  },
];

export function Deprecated() {
  return (
    <Section
      id="deprecated"
      title="Deprecated and aliases"
      description="Compatibility aliases and retired names. An alias still resolves, but new work uses the canonical name; each row names the replacement and the reason."
    >
      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <Table className="min-w-[560px]">
          <TableCaption className="sr-only">
            Retired names and their replacements
          </TableCaption>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="px-4 py-2">Alias</TableHead>
              <TableHead className="px-4 py-2">Use instead</TableHead>
              <TableHead className="px-4 py-2">Why</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {RETIRED.map((entry) => (
              <TableRow key={entry.alias} className="hover:bg-transparent">
                <TableCell className="px-4 py-3">
                  <Code>{entry.alias}</Code>
                </TableCell>
                <TableCell className="px-4 py-3">
                  <Code>{entry.instead}</Code>
                </TableCell>
                <TableCell className="px-4 py-3 text-[13px] leading-5 whitespace-normal text-muted-foreground">
                  {entry.why}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <p className={cn(CAP, "mt-3")}>
        The alias rows still resolve in globals.css; this table records their
        canonical replacement. Nothing else is deprecated, and if a name is not
        here, it was never a public name.
      </p>
    </Section>
  );
}
