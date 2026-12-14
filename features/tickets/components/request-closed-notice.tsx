// A closed request keeps its conversation readable and replaces the composer
// with this pinned full-width panel. Customer reopen is reply-only and staff
// reopen lives on P-10; the frame's "Start a new request" is a deliberate
// deviation.
export function RequestClosedNotice() {
  return (
    <section
      data-request-closed-notice
      aria-labelledby="request-closed-title"
      className="rounded-xl border border-border bg-muted p-4"
    >
      <p
        id="request-closed-title"
        className="text-base leading-[1.65] font-semibold text-foreground"
      >
        This request is closed
      </p>
      <p className="mt-1 text-base leading-[1.65] text-muted-foreground">
        Staff can reopen it.
      </p>
    </section>
  );
}
