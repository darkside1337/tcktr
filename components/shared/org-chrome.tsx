"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";

type OrgChromeContextValue = {
  hide: () => void;
  restore: () => void;
};

const OrgChromeContext = createContext<OrgChromeContextValue>({
  hide: () => {},
  restore: () => {},
});

const ORG_P21_CHROME_CSS =
  "[data-org-shell]:has([data-org-p21]) [data-org-chrome]{display:none}";

export function isOrgChromeHidden(
  hiddenPathname: string | null,
  pathname: string,
): boolean {
  return hiddenPathname !== null && hiddenPathname === pathname;
}

export function HideOrgChromeOnMount() {
  const { hide, restore } = useContext(OrgChromeContext);
  useEffect(() => {
    hide();
    return restore;
  }, [hide, restore]);
  return null;
}

type OrgChromeProps = {
  variant: "customer" | "staff";
  skip: ReactNode;
  demoBar?: ReactNode;
  header: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
};

// The root P-21 surface must not inherit the organisation chrome, but a
// segment-level not-found boundary renders inside the org layout. Suppression
// is scoped to the not-found pathname and restored on unmount/path change so a
// client navigation out of P-21 brings the full shell back. The recovery shell
// renders its own minimal chrome without OrgChrome and keeps DemoBar visible.
export function OrgChrome({
  variant,
  skip,
  demoBar,
  header,
  aside,
  children,
}: OrgChromeProps) {
  const pathname = usePathname();
  const [hiddenPathname, setHiddenPathname] = useState<string | null>(null);
  const hide = useCallback(() => setHiddenPathname(pathname), [pathname]);
  const restore = useCallback(() => {
    setHiddenPathname((current) => (current === pathname ? null : current));
  }, [pathname]);
  const hidden = isOrgChromeHidden(hiddenPathname, pathname);
  const contextValue = useMemo(() => ({ hide, restore }), [hide, restore]);

  return (
    <OrgChromeContext.Provider value={contextValue}>
      <style dangerouslySetInnerHTML={{ __html: ORG_P21_CHROME_CSS }} />
      <div data-org-shell="" className="flex min-h-svh flex-col bg-background">
        {hidden ? null : (
          <div data-org-chrome="" className="contents">
            {skip}
          </div>
        )}
        {demoBar}
        {hidden ? null : (
          <div data-org-chrome="" className="contents">
            {header}
          </div>
        )}
        {variant === "customer" ? (
          <main
            id="main-content"
            data-shell="customer"
            className="group/shell mx-auto flex min-h-0 w-full max-w-[880px] flex-1 flex-col"
          >
            {children}
          </main>
        ) : (
          <div className="flex min-h-0 flex-1">
            {hidden ? null : (
              <aside
                data-org-chrome=""
                className="hidden w-[200px] shrink-0 border-e border-border bg-card md:block"
              >
                {aside}
              </aside>
            )}
            <main
              id="main-content"
              data-shell="staff"
              className="group/shell flex min-h-0 min-w-0 flex-1 flex-col"
            >
              {children}
            </main>
          </div>
        )}
      </div>
    </OrgChromeContext.Provider>
  );
}
