import type { AttachmentRejectionReason } from "@/lib/observability/errors";

export type AttachmentFailureReason = AttachmentRejectionReason | "quota";
