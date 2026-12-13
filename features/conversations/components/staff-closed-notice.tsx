// A closed ticket keeps its thread readable and replaces the composer with
// this pinned notice. The explicit reopen action is S-07.
export function StaffClosedNotice() {
  return (
    <section
      data-staff-closed-notice
      aria-labelledby="staff-closed-title"
      className="rounded-xl border border-border bg-muted px-4 py-3"
    >
      <p
        id="staff-closed-title"
        className="text-[13px] leading-5 font-medium text-foreground"
      >
        This ticket is closed
      </p>
      <p className="mt-0.5 text-[13px] leading-5 text-muted-foreground">
        Reopening arrives in a later release.
      </p>
    </section>
  );
}
