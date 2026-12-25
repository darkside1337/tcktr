"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

type OrgChromeContextValue = {
  hide: () => void;
};

const OrgChromeContext = createContext<OrgChromeContextValue>({
  hide: () => {},
});

export function HideOrgChromeOnMount() {
  const { hide } = useContext(OrgChromeContext);
  useEffect(() => {
    hide();
  }, [hide]);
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
// segment-level not-found boundary renders inside the org layout. On a
// normal page notFound, the boundary signals this wrapper to drop the chrome;
// the demo recovery shell renders its own minimal chrome and never hides the
// sandbox ribbon.
export function OrgChrome({
  variant,
  skip,
  demoBar,
  header,
  aside,
  children,
}: OrgChromeProps) {
  const [hidden, setHidden] = useState(false);
  const hide = useCallback(() => setHidden(true), []);

  if (hidden) {
    return (
      <OrgChromeContext.Provider value={{ hide }}>
        {demoBar}
        {children}
      </OrgChromeContext.Provider>
    );
  }

  return (
    <OrgChromeContext.Provider value={{ hide }}>
      {variant === "customer" ? (
        <div className="flex min-h-svh flex-col bg-background">
          {skip}
          {demoBar}
          {header}
          <main
            id="main-content"
            data-shell="customer"
            className="group/shell mx-auto flex min-h-0 w-full max-w-[880px] flex-1 flex-col"
          >
            {children}
          </main>
        </div>
      ) : (
        <div className="flex min-h-svh flex-col bg-background">
          {skip}
          {demoBar}
          {header}
          <div className="flex min-h-0 flex-1">
            <aside className="hidden w-[200px] shrink-0 border-e border-border bg-card md:block">
              {aside}
            </aside>
            <main
              id="main-content"
              data-shell="staff"
              className="group/shell flex min-h-0 min-w-0 flex-1 flex-col"
            >
              {children}
            </main>
          </div>
        </div>
      )}
    </OrgChromeContext.Provider>
  );
}
