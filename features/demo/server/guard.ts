import "server-only";
import { cache } from "react";
import type { DemoAssignmentSummary } from "@/features/demo/domain";

// Shared per-request demo guard. WP-SERVICE implements cookie resolution,
// lazy expiry and memoization; UI surfaces consume the same result once.
export type DemoRequestContext =
  | { status: "disabled" }
  | { status: "none" }
  | { status: "active"; assignment: DemoAssignmentSummary }
  | { status: "expired" };

export const getDemoRequestContext = cache(
  async (): Promise<DemoRequestContext> => ({ status: "none" }),
);
