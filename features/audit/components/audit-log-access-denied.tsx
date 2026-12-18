import Link from "next/link";
import { RoleDenied } from "../../../components/shared/role-denied";
import { buttonVariants } from "../../../components/ui/button";

// P-23 in the shell: an agent reads the audit-log boundary, a customer keeps
// the existing staff-route copy. The layout is never the boundary.
export function AuditLogAccessDenied({
  organizationName,
  organizationSlug,
  isAgent,
}: {
  organizationName: string;
  organizationSlug: string;
  isAgent: boolean;
}) {
  const copy = isAgent
    ? {
        title: "Only owners and admins can read the audit log",
        explanation: `You are an agent in ${organizationName}. The audit log belongs to owners and admins. You can still work the queue.`,
        action: "Back to queue",
        note: "Ask an owner or admin to check the log.",
      }
    : {
        title: "Only staff can use this screen",
        explanation: `You are a customer in ${organizationName}. This screen belongs to owners, admins and agents. Your requests are still available.`,
        action: "Back to your requests",
        note: "Ask an owner or admin if you need something changed.",
      };

  return (
    <>
      <h1 className="sr-only">Audit log</h1>
      <RoleDenied
        title={copy.title}
        explanation={copy.explanation}
        action={
          <Link
            href={`/o/${organizationSlug}/tickets`}
            className={buttonVariants()}
          >
            {copy.action}
          </Link>
        }
        note={copy.note}
      />
    </>
  );
}
