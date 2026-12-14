import type { ReactNode } from "react";

// A closed ticket keeps its thread readable and replaces the composer with
// the frame's full-width bottom panel. StaffClosedNoticeLive owns the action
// and the polite status around it.
export function StaffClosedNotice({ children }: { children?: ReactNode }) {
  return (
    <section
      data-staff-closed-notice
      aria-labelledby="staff-closed-title"
      className="shrink-0 border-t border-border bg-card px-4 py-4 md:px-6"
    >
      <p
        id="staff-closed-title"
        tabIndex={-1}
        className="text-base leading-6 font-semibold text-foreground outline-none"
      >
        This ticket is closed
      </p>
      <p className="mt-1 text-base leading-[1.65] text-muted-foreground">
        Reopen the ticket to reply.
      </p>
      {children ? <div className="mt-3">{children}</div> : null}
    </section>
  );
}
