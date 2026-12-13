"use client";

import { cn } from "cn";
import { useEffect, useState } from "react";

import { FOCUS_RING } from "./vocabulary";

export type SectionLink = {
  id: string;
  label: string;
};

export function SectionNav({ sections }: { sections: SectionLink[] }) {
  const [active, setActive] = useState(sections[0]?.id ?? "");

  useEffect(() => {
    const update = () => {
      const marker = window.innerHeight * 0.45;
      let current = sections[0]?.id ?? "";

      for (const section of sections) {
        const element = document.getElementById(section.id);

        if (element && element.getBoundingClientRect().top <= marker) {
          current = section.id;
        }
      }

      setActive(current);
    };

    const observer = new IntersectionObserver(update, {
      rootMargin: "-10% 0px -55% 0px",
      threshold: 0,
    });

    sections.forEach((section) => {
      const element = document.getElementById(section.id);

      if (element) observer.observe(element);
    });

    update();

    return () => observer.disconnect();
  }, [sections]);

  useEffect(() => {
    const syncFromHash = () => {
      const id = window.location.hash.slice(1);

      if (sections.some((section) => section.id === id)) {
        setActive(id);
      }
    };

    syncFromHash();
    window.addEventListener("hashchange", syncFromHash);
    window.addEventListener("popstate", syncFromHash);

    return () => {
      window.removeEventListener("hashchange", syncFromHash);
      window.removeEventListener("popstate", syncFromHash);
    };
  }, [sections]);

  const jump = (id: string) => {
    setActive(id);
    const target = document.getElementById(id);

    if (target) {
      target.scrollIntoView({ block: "start" });
      // The anchor used to move fragment focus; keep that for keyboard and
      // screen-reader users now that the click is intercepted. Targets carry
      // tabIndex={-1} in page.tsx; focus() no-ops if one does not.
      target.focus({ preventScroll: true });
    }

    history.replaceState(null, "", `#${id}`);
  };

  return (
    <>
      <div className="order-last basis-full xl:hidden">
        <label htmlFor="section-jump" className="sr-only">
          Jump to section
        </label>
        <select
          id="section-jump"
          value={active}
          onChange={(event) => jump(event.target.value)}
          className={cn(
            "h-9 w-full rounded-md border border-border bg-card px-3 text-sm text-foreground",
            FOCUS_RING,
          )}
        >
          {sections.map((section) => (
            <option key={section.id} value={section.id}>
              {section.label}
            </option>
          ))}
        </select>
      </div>

      <nav
        aria-label="Page sections"
        className="order-last hidden basis-full min-w-0 items-center gap-1 overflow-x-auto p-1 xl:flex"
      >
        {sections.map((section) => {
          const current = section.id === active;

          return (
            <a
              key={section.id}
              href={`#${section.id}`}
              aria-current={current ? "location" : undefined}
              onClick={(event) => {
                // Modified clicks and middle clicks stay the browser's job;
                // a plain left click shares the select's jump path.
                if (
                  event.metaKey ||
                  event.ctrlKey ||
                  event.shiftKey ||
                  event.altKey ||
                  event.button !== 0
                ) {
                  return;
                }

                event.preventDefault();
                jump(section.id);
              }}
              className={cn(
                "shrink-0 rounded-full px-3 py-1.5 text-[13px] leading-5 font-medium whitespace-nowrap transition-colors duration-150",
                current
                  ? "bg-muted text-foreground"
                  : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                FOCUS_RING,
              )}
            >
              {section.label}
            </a>
          );
        })}
      </nav>
    </>
  );
}
