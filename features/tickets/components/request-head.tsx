// The P-12 create head: the screen title and its lead. Attachment limits and
// types belong to the attachment control in the form, not to this head.
export function RequestHead() {
  return (
    <header className="flex flex-col gap-2">
      <h1 className="text-[22px] leading-[30px] font-semibold text-foreground">
        New request
      </h1>
      <p className="text-[13px] leading-5 text-muted-foreground">
        Tell us what is happening and we will reply here.
      </p>
    </header>
  );
}
