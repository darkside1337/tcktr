import { TcktrLogo } from "./tcktr-logo";

// The reverse lockup is white and disappears on the light canvas, so light
// renders the primary (navy) treatment instead. Neither copy carries a name:
// the enclosing link is labelled.
export function HeaderLockup({ width }: { width: number }) {
  return (
    <>
      <TcktrLogo
        arrangement="horizontal"
        treatment="reverse"
        width={width}
        decorative
        className="hidden h-[30px] w-auto dark:block"
      />
      <TcktrLogo
        arrangement="horizontal"
        treatment="primary"
        width={width}
        decorative
        className="block h-[30px] w-auto dark:hidden"
      />
    </>
  );
}
