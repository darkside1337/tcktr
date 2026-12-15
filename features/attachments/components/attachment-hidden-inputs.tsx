import type { ReactNode } from "react";

// The hidden inputs carrying uploaded attachment ids into the server action.
export function AttachmentHiddenInputs({
  ids,
}: {
  ids: readonly string[];
}): ReactNode {
  return (
    <>
      {ids.map((id) => (
        <input key={id} type="hidden" name="attachmentIds" value={id} />
      ))}
    </>
  );
}
