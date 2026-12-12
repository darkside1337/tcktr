// A closed request keeps its conversation readable and replaces the composer
// with this pinned notice. Reopening is S-07 and replies are S-05.
export function RequestClosedNotice() {
  return (
    <section
      data-request-closed-notice
      aria-labelledby="request-closed-title"
      className="rounded-xl border border-border bg-muted px-4 py-3"
    >
      <p
        id="request-closed-title"
        className="text-[13px] leading-5 font-medium text-foreground"
      >
        This request is closed
      </p>
      <p className="mt-0.5 text-[13px] leading-5 text-muted-foreground">
        Staff can reopen it. Replies arrive in a later release.
      </p>
    </section>
  );
}
