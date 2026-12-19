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

import { MotionDemo } from "@/app/design-system/_components/motion-demo";
import { CAP, Subhead } from "@/app/design-system/_components/vocabulary";
import { Code, Section } from "./shared";

const MOTION_TOKENS = [
  {
    property: "Colour and border",
    duration: "150ms",
    easing: "ease-out",
    use: "Hover, focus and pressed states.",
  },
  {
    property: "Surface enter",
    duration: "240ms",
    easing: "ease-out",
    use: "Panels and notices that enter.",
  },
  {
    property: "Spinner",
    duration: "1000ms",
    easing: "linear",
    use: "One rotation while a request is in flight.",
  },
];

export function Motion() {
  return (
    <Section
      id="motion"
      title="Motion"
      description="Quick and understated: state changes land in 150ms, surfaces in 240ms, and the spinner is the only loop. Nothing moves on first paint."
    >
      <div className="space-y-8">
        <MotionDemo />

        <div>
          <Subhead note="one duration per job">Motion tokens</Subhead>
          <div className="overflow-x-auto rounded-xl border border-border bg-card">
            <Table className="min-w-[560px]">
              <TableCaption className="sr-only">
                Motion tokens, durations and easing
              </TableCaption>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="px-4 py-2">Property</TableHead>
                  <TableHead className="px-4 py-2">Duration</TableHead>
                  <TableHead className="px-4 py-2">Easing</TableHead>
                  <TableHead className="px-4 py-2">Use</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {MOTION_TOKENS.map((token) => (
                  <TableRow
                    key={token.property}
                    className="hover:bg-transparent"
                  >
                    <TableHead
                      scope="row"
                      className="px-4 py-3 text-[13px] leading-5 text-foreground"
                    >
                      {token.property}
                    </TableHead>
                    <TableCell className="px-4 py-3">
                      <Code>{token.duration}</Code>
                    </TableCell>
                    <TableCell className="px-4 py-3">
                      <code className={cn(CAP, "font-mono")}>
                        {token.easing}
                      </code>
                    </TableCell>
                    <TableCell className="px-4 py-3 text-[13px] leading-5 whitespace-normal text-muted-foreground">
                      {token.use}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <p className={cn(CAP, "mt-3")}>
            The demo above follows the reduced-motion setting of your operating
            system, and the checkbox simulates it. Durations are 150ms for
            colour and border, 240ms for panels and 1000ms for the spinner.
          </p>
        </div>
      </div>
    </Section>
  );
}
