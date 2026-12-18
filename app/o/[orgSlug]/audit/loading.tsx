import { AuditLogLoading } from "../../../../features/audit/components/audit-log-states";

// One route-level loading boundary; the page adds no second Suspense.
export default function Loading() {
  return <AuditLogLoading />;
}
