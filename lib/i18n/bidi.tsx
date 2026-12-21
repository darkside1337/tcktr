import type { ReactNode } from "react";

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

// User-generated leaf text: let the content pick its own direction.
export function AutoIsolate({ children, className }: IsolateProps) {
  return (
    <bdi dir="auto" className={className}>
      {children}
    </bdi>
  );
}
