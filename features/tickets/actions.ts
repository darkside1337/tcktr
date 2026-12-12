import type { TicketFieldErrors } from "./schemas";

export type CreateTicketActionState =
  | { status: "idle" }
  | {
      status: "error";
      code:
        | "validation"
        | "forbidden"
        | "rate-limit"
        | "unauthenticated"
        | "unknown";
      fieldErrors: TicketFieldErrors;
      notice: string;
      values: {
        subject: string;
        description: string;
        idempotencyKey: string;
      };
    };

export async function createTicketAction(
  _previous: CreateTicketActionState,
  _formData: FormData,
): Promise<CreateTicketActionState> {
  throw new Error("S-03 stub");
}
