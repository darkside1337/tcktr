"use client";

import { useEffect, useState, type ReactNode } from "react";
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

// The menu is a popover on a fine pointer and a bottom sheet on the phone
// layout. The trigger is owned here; the actions are passed as content so a
// Server Component row never ships its whole record to the client.
function useCompactMenu() {
  const [compact, setCompact] = useState(false);

  useEffect(() => {
    const query = window.matchMedia("(max-width: 767px)");
    const update = () => setCompact(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  return compact;
}

type RowMenuProps = {
  label: string;
  children: ReactNode;
  className?: string;
};

export function RowMenu({ label, children, className }: RowMenuProps) {
  const compact = useCompactMenu();
  const [open, setOpen] = useState(false);

  const trigger = (
    <Button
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
    // Any action closes the surface; the action itself may open the shared
    // AlertDialog or surface a notice.
    <div className="flex flex-col gap-1" onClick={() => setOpen(false)}>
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
