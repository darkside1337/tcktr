import type enMessages from "@/messages/en.json";

type StringLeaves<T> = T extends string
  ? never
  : {
      [K in keyof T & string]: T[K] extends string
        ? K
        : `${K}.${StringLeaves<T[K]>}`;
    }[keyof T & string];

// Every dotted path that resolves to a string in messages/en.json. Typing the
// path here keeps feature maps honest at compile time without importing the
// catalog at runtime (this module stays browser-safe).
export type MessageKey = StringLeaves<typeof enMessages>;
