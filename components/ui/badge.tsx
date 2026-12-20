import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";

const badgeVariants = cva(
  "group/badge inline-flex h-6 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-full border border-border bg-muted px-2.5 text-[13px] leading-5 font-medium whitespace-nowrap text-foreground transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring has-data-[icon=inline-end]:pe-2 has-data-[icon=inline-start]:ps-2 aria-invalid:border-destructive aria-invalid:ring-2 aria-invalid:ring-destructive/40 [&>svg]:pointer-events-none [&>svg]:size-3.5",
  {
    variants: {
      variant: {
        default: "border-border bg-muted text-foreground [a]:hover:bg-muted/80",
        secondary:
          "border-border bg-muted text-foreground [a]:hover:bg-muted/80",
        destructive:
          "border-destructive bg-transparent text-destructive [a]:hover:bg-destructive/10",
        outline:
          "border-border bg-transparent text-foreground [a]:hover:bg-muted",
        ghost:
          "border-transparent bg-transparent text-foreground [a]:hover:bg-muted",
        // Status dot+word pill: no border or fill; the consumer supplies the
        // status-colour text class and a 6px `bg-current` dot as a child.
        status:
          "gap-1.5 border-transparent bg-transparent text-foreground [a]:hover:bg-transparent",
        // Matches Button's link variant: the reading-aware cobalt, not the
        // primary fill token, so the text clears 4.5:1 in both readings.
        link: "border-transparent bg-transparent text-focus underline-offset-4 hover:underline",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

function Badge({
  className,
  variant = "default",
  render,
  ...props
}: useRender.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return useRender({
    defaultTagName: "span",
    props: mergeProps<"span">(
      {
        className: cn(badgeVariants({ variant }), className),
      },
      props,
    ),
    render,
    state: {
      slot: "badge",
      variant,
    },
  });
}

export { Badge, badgeVariants };
