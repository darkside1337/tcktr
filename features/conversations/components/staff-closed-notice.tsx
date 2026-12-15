import type { ReactNode } from "react";

// A closed ticket keeps its thread readable and replaces the composer with
// the frame's full-width bottom panel. The long reopen copy shows at md and
// up; the phone frame drops the "until the ticket is reopened" clause. The
// action (the live Reopen form) sits right-aligned on desktop and stretches
// full-width on phone. StaffClosedNoticeLive owns the action and the polite
// status around it.
export function StaffClosedNotice({ children }: { children?: ReactNode }) {
  return (
    <section
      data-staff-closed-notice
      aria-labelledby="staff-closed-title"
      className="shrink-0 border-t border-border bg-card px-4 py-4 md:px-6"
    >
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0">
          <p
            id="staff-closed-title"
            tabIndex={-1}
            className="text-base leading-6 font-semibold text-foreground outline-none"
          >
            This ticket is closed
          </p>
          <p className="mt-1 text-base leading-[1.65] text-muted-foreground">
            <span className="max-md:hidden">
              Customers and staff cannot reply until the ticket is reopened.
              Reopening returns it to the queue with its history intact.
            </span>
            <span className="md:hidden">
              Customers and staff cannot reply. Reopening returns it to the
              queue with its history intact.
            </span>
          </p>
        </div>
        {children ? (
          <div className="shrink-0 md:ml-6 [&_button]:max-md:w-full">
            {children}
          </div>
        ) : null}
      </div>
    </section>
  );
}
