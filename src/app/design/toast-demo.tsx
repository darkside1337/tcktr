"use client";

import { CheckCircle2Icon, InfoIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Toaster, toast } from "@/components/ui/toast";

export function ToastDemo() {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          onClick={() =>
            toast.add({
              title: "Draft saved",
              description: "Your changes are stored locally until you publish.",
              type: "info",
            })
          }
        >
          <InfoIcon data-icon="inline-start" />
          Show info toast
        </Button>
        <Button
          variant="outline"
          onClick={() =>
            toast.add({
              title: "Ticket resolved",
              description: "The customer has been notified by email.",
              type: "success",
            })
          }
        >
          <CheckCircle2Icon data-icon="inline-start" />
          Show success toast
        </Button>
      </div>
      <Toaster />
    </div>
  );
}
