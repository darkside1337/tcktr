import { Fragment, type ReactNode } from "react";

// Bidi isolation for mixed-direction content (plan §2 "Bidi policy").
// Latin identifiers keep their own LTR order inside Arabic, while user text
// takes the direction of its first strong character instead of the page's.

const LTR_ISOLATE_START = "\u2066";
const AUTO_ISOLATE_START = "\u2068";
const ISOLATE_END = "\u2069";

export function isolateLtr(value: string): string {
  return `${LTR_ISOLATE_START}${value}${ISOLATE_END}`;
}

export function isolateAuto(value: string): string {
  return `${AUTO_ISOLATE_START}${value}${ISOLATE_END}`;
}

export type IsolateText = (value: string) => string;

export const identityIsolate: IsolateText = (value) => value;

// Marks an element whose content the browser should isolate.
export const BIDI_ISOLATE = "[unicode-bidi:isolate]";

// The policy everywhere is "isolate only on RTL": English output stays
// byte-identical and Arabic gets the isolates.
export function isolateLtrOnRtl(value: string, rtl: boolean): string {
  return rtl ? isolateLtr(value) : value;
}

export function isolateAutoOnRtl(value: string, rtl: boolean): string {
  return rtl ? isolateAuto(value) : value;
}

export function bidiIsolatorsFor(rtl: boolean): {
  ltr: IsolateText;
  auto: IsolateText;
} {
  return {
    ltr: (value) => isolateLtrOnRtl(value, rtl),
    auto: (value) => isolateAutoOnRtl(value, rtl),
  };
}

type IsolateProps = {
  children: ReactNode;
  className?: string;
};

// Ticket keys, emails, URLs, slugs and filenames: the content is Latin.
export function LtrIsolate({ children, className }: IsolateProps) {
  return (
    <bdi dir="ltr" className={className}>
      {children}
    </bdi>
  );
}

// Ticket keys inside translated copy keep their LTR order on RTL; English is
// returned unchanged.
export function LtrIsolateTicketKeys({
  text,
  rtl,
}: {
  text: string;
  rtl: boolean;
}): ReactNode {
  if (!rtl || !text.includes("TCK-")) return text;
  return text
    .split(/(TCK-\d+)/g)
    .map((part, index) =>
      index % 2 === 1 ? (
        <LtrIsolate key={index}>{part}</LtrIsolate>
      ) : (
        <Fragment key={index}>{part}</Fragment>
      ),
    );
}

// User-generated leaf text: let the content pick its own direction.
export function AutoIsolate({ children, className }: IsolateProps) {
  return (
    <bdi dir="auto" className={className}>
      {children}
    </bdi>
  );
}
