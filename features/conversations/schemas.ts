export type ReplyVisibility = "public" | "internal";

export type ReplyInput = {
  body: string;
  visibility: ReplyVisibility;
  idempotencyKey: string;
};

export type ReplyFieldErrors = { body?: string };
