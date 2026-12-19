import { cn } from "cn";

import { TOKEN_BLOCKS, type TokenMap } from "@/app/design-system/_data/tokens";
import { CopyButton } from "@/app/design-system/_components/copy-button";
import {
  CAP,
  PANEL,
  Subhead,
} from "@/app/design-system/_components/vocabulary";
import { Code, Section } from "./shared";

const tokenBlock = (values: TokenMap) =>
  Object.entries(values)
    .map(([token, value]) => `  --${token}: ${value};`)
    .join("\n");

const TOKEN_CSS = `:root {\n${tokenBlock(TOKEN_BLOCKS.dark)}\n}\n\n.light {\n${tokenBlock(TOKEN_BLOCKS.light)}\n}`;

export function TokenReference() {
  return (
    <Section
      id="tokens"
      title="Token reference"
      description="Every custom property declared in app/globals.css, parsed at render time. Dark is the default; add the light class to the html element to remap every value."
    >
      <div>
        <Subhead note="read from app/globals.css">
          CSS custom properties
        </Subhead>
        <div className={cn(PANEL, "overflow-x-auto")}>
          <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-2">
            <p className={cn(CAP, "font-mono")}>app/globals.css</p>
            <CopyButton value={TOKEN_CSS} label="full token block" />
          </div>
          <pre className="p-4 font-mono text-[13px] leading-5 text-foreground">
            <code>{TOKEN_CSS}</code>
          </pre>
        </div>
        <p className={cn(CAP, "mt-3 max-w-[78ch]")}>
          app/globals.css is the source of truth. This block is a live reading
          of that file, so it cannot drift from what ships. The only switch
          between the dark and light readings is{" "}
          <Code>{'<html class="light">'}</Code>.
        </p>
      </div>
    </Section>
  );
}
