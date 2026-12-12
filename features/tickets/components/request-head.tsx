// The P-12 create head: the screen title with the attachment limits stated
// before the form. S-08 makes the attachment control live; the limits belong
// to the head now.
export function RequestHead() {
  return (
    <header className="flex flex-col gap-2">
      <h1 className="text-[22px] leading-[30px] font-semibold text-foreground">
        New request
      </h1>
      <p className="text-[13px] leading-5 text-muted-foreground">
        Up to 5 files, 10 MB each, 25 MB combined.
      </p>
    </header>
  );
}
