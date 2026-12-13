// A closed ticket keeps its thread readable and replaces the composer with
// the frame's full-width bottom panel. The explicit reopen action is S-07.
export function StaffClosedNotice() {
  return (
    <section
      data-staff-closed-notice
      aria-labelledby="staff-closed-title"
      className="shrink-0 border-t border-border bg-card px-4 py-4 md:px-6"
    >
      <p
        id="staff-closed-title"
        className="text-base leading-6 font-semibold text-foreground"
      >
        This ticket is closed
      </p>
      <p className="mt-1 text-base leading-[1.65] text-muted-foreground">
        Reopening arrives in a later release.
      </p>
    </section>
  );
}
