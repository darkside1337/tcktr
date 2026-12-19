import { cn } from "cn";
import { Link2 } from "lucide-react";
import type { ReactNode } from "react";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Checkbox as UiCheckbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import {
  SECTION_META,
  type SectionId,
} from "@/app/design-system/_data/sections";
import { CopyButton } from "@/app/design-system/_components/copy-button";
import {
  BODY,
  CAP,
  FOCUS_RING,
  H,
  PANEL,
} from "@/app/design-system/_components/vocabulary";

export function Code({ children }: { children: ReactNode }) {
  return (
    <code
      className={cn(
        CAP,
        "rounded-md border border-border bg-muted px-1.5 py-0.5 font-mono text-foreground",
      )}
    >
      {children}
    </code>
  );
}

export function Section({
  id,
  title,
  description,
  children,
}: {
  id: SectionId;
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  const { number, reviewed } = SECTION_META[id];

  return (
    <section
      id={id}
      tabIndex={-1}
      aria-labelledby={`${id}-title`}
      className="scroll-mt-36 border-t border-border pt-10 sm:scroll-mt-24"
    >
      <div className="group flex items-baseline gap-3">
        <span className={cn(CAP, "tabular-nums")}>{number}</span>
        <h2 id={`${id}-title`} className={H}>
          {title}
        </h2>
        <a
          href={`#${id}`}
          aria-label={`Link to ${title}`}
          className={cn(
            "rounded-md opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100",
            FOCUS_RING,
          )}
        >
          <Link2
            aria-hidden="true"
            className="size-3.5 text-muted-foreground"
          />
        </a>
      </div>
      <p className={cn(CAP, "mt-1")}>Last reviewed {reviewed} · Atlas</p>
      {description ? (
        <p className={cn(BODY, "mt-2 max-w-[72ch] text-muted-foreground")}>
          {description}
        </p>
      ) : null}
      <div className="mt-6">{children}</div>
    </section>
  );
}

export function UsageSnippet({
  title,
  code,
  note,
}: {
  title: string;
  code: string;
  note?: ReactNode;
}) {
  return (
    <div className={PANEL}>
      <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-2">
        <p className="text-[13px] leading-5 font-medium text-foreground">
          {title}
        </p>
        <CopyButton value={code} label={title} />
      </div>
      <pre className="overflow-x-auto p-4">
        <code className="font-mono text-[13px] leading-5">{code}</code>
      </pre>
      {note ? (
        <p className={cn(CAP, "border-t border-border px-4 py-2")}>{note}</p>
      ) : null}
    </div>
  );
}

export function Initials({
  initials,
  size = "default",
}: {
  initials: string;
  size?: "sm" | "default" | "lg";
}) {
  return (
    <Avatar size={size} aria-hidden="true">
      <AvatarFallback>{initials}</AvatarFallback>
    </Avatar>
  );
}

export type FieldAria = {
  id: string;
  required: true | undefined;
  "aria-invalid": true | undefined;
  "aria-describedby": string | undefined;
};

export function Field({
  id,
  label,
  hint,
  error,
  required = false,
  children,
}: {
  id: string;
  label: string;
  hint?: ReactNode;
  error?: ReactNode;
  required?: boolean;
  children: (aria: FieldAria) => ReactNode;
}) {
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy =
    [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ") ||
    undefined;
  const aria: FieldAria = {
    id,
    required: required || undefined,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": describedBy,
  };

  return (
    <div className="min-w-0">
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <Label htmlFor={id} className={cn(CAP, "font-medium text-foreground")}>
          {label}
          {required ? (
            <span aria-hidden="true" className="text-destructive">
              *
            </span>
          ) : null}
        </Label>
        {hint ? (
          <span id={hintId} className={CAP}>
            {hint}
          </span>
        ) : null}
      </div>
      {children(aria)}
      {error ? (
        <p
          id={errorId}
          className={cn(
            CAP,
            "mt-1.5 flex items-start gap-1.5 text-destructive",
          )}
        >
          <span
            aria-hidden="true"
            className="mt-1 size-1.5 shrink-0 rounded-full bg-destructive"
          />
          <span>{error}</span>
        </p>
      ) : null}
    </div>
  );
}

export function Checkbox({
  id,
  label,
  defaultChecked,
  disabled,
}: {
  id: string;
  label: string;
  defaultChecked?: boolean;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-start gap-2.5">
      <UiCheckbox
        id={id}
        defaultChecked={defaultChecked}
        disabled={disabled}
        className="mt-0.5"
      />
      <Label htmlFor={id} className="text-base leading-[1.5]">
        {label}
      </Label>
    </div>
  );
}

export function SelectControl({
  id,
  label,
  items,
  defaultValue,
}: {
  id: string;
  label: string;
  items: Array<{ value: string; label: string }>;
  defaultValue: string;
}) {
  return (
    <div className="min-w-0">
      <Label
        id={`${id}-label`}
        className={cn(CAP, "font-medium text-foreground")}
      >
        {label}
      </Label>
      <div className="mt-1.5">
        <Select items={items} defaultValue={defaultValue}>
          <SelectTrigger
            id={id}
            aria-labelledby={`${id}-label`}
            className="w-full text-base"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {items.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}
