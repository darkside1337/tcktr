import type { KeyboardEvent } from "react";

// Enter sends; Shift+Enter inserts a newline. An IME composition in progress
// or a held Ctrl, Cmd or Alt leaves the key to the textarea.
export function submitsOnEnter(
  event: KeyboardEvent<HTMLTextAreaElement>,
): boolean {
  return (
    event.key === "Enter" &&
    !event.shiftKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey &&
    !event.nativeEvent.isComposing
  );
}
