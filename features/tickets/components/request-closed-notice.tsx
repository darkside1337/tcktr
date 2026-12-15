import Link from "next/link";
import { buttonVariants } from "../../../components/ui/button";

// A closed request keeps its conversation readable and replaces the composer
// with this pinned full-width panel. Reopening is staff-only on P-10; the
// customer's exit is a secondary link to a new request on P-12. The caller
// supplies `newRequestHref` built from the validated organisation slug
// (`/o/${organizationSlug}/tickets/new`) so the link can never carry a slug
// from user input; omitted, the panel renders without the link.
export function RequestClosedNotice({
  organizationName = "Northwind",
  newRequestHref,
}: {
  organizationName?: string;
  newRequestHref?: string;
}) {
  return (
    <section
      data-request-closed-notice
      aria-labelledby="request-closed-title"
      className="rounded-xl border border-border bg-muted p-4"
    >
      <p
        id="request-closed-title"
        className="text-base leading-[1.65] text-foreground"
      >
        {`This request is closed. A member of the ${organizationName} team can reopen it for you if you need more help.`}
      </p>
      {newRequestHref ? (
        <Link
          href={newRequestHref}
          className={`${buttonVariants({ variant: "secondary" })} mt-3 max-md:w-full`}
        >
          Start a new request
        </Link>
      ) : null}
    </section>
  );
}
