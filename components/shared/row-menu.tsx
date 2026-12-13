"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { MoreHorizontalIcon } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";

// Presentation follows the viewport: a popover at tablet and desktop widths
// and a bottom sheet below 768px. A coarse pointer only enlarges the trigger;
// it does not choose the surface. The trigger is owned here; the actions are
// passed as content so a Server Component row never ships its whole record to
// the client.
function useCompactMenu(closeMenu: () => void) {
  const [compact, setCompact] = useState(false);
  const settled = useRef(false);

  useEffect(() => {
    const query = window.matchMedia("(max-width: 767px)");
    const update = () => {
      setCompact(query.matches);
      // The first update only reveals the real viewport after hydration, so a
      // menu opened in that window keeps its open state. Later crossings close
      // it, so an open popover cannot reappear as a sheet (or the reverse).
      if (settled.current) {
        closeMenu();
      }
      settled.current = true;
    };
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, [closeMenu]);

  return compact;
}

type RowMenuProps = {
  label: string;
  children: ReactNode;
  className?: string;
};

export function RowMenu({ label, children, className }: RowMenuProps) {
  const [open, setOpen] = useState(false);
  const closeMenu = useCallback(() => setOpen(false), []);
  const compact = useCompactMenu(closeMenu);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const trigger = (
    <Button
      ref={triggerRef}
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label={label}
      className={cn("[@media(pointer:coarse)]:size-11", className)}
    >
      <MoreHorizontalIcon aria-hidden="true" />
    </Button>
  );

  const actions = (
    // Any action closes the surface. Return focus to the trigger first: an
    // action that opens the shared AlertDialog records the focused element as
    // its return target, and that action button is about to unmount.
    <div
      className="flex flex-col gap-1"
      onClick={() => {
        triggerRef.current?.focus();
        setOpen(false);
      }}
    >
      {children}
    </div>
  );

  if (compact) {
    return (
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger render={trigger} />
        <SheetContent side="bottom" className="max-h-[80svh] gap-0">
          <SheetHeader>
            <SheetTitle>{label}</SheetTitle>
          </SheetHeader>
          <div className="mt-4 overflow-y-auto">{actions}</div>
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={trigger} />
      <PopoverContent align="end" className="w-56 gap-0 p-1">
        <PopoverTitle className="sr-only">{label}</PopoverTitle>
        {actions}
      </PopoverContent>
    </Popover>
  );
}
