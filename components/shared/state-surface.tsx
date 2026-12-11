import {
  AlertCircle,
  Lock,
  Search,
  Users,
  type LucideIcon,
} from "lucide-react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";

const surfaceVariants = cva(
  "mx-auto flex w-full flex-col items-center text-center",
  {
    variants: {
      size: {
        inline: "max-w-[560px] px-4 py-6",
        page: "max-w-[480px] px-6 py-8 md:px-12",
      },
    },
    defaultVariants: { size: "inline" },
  },
);

const ICONS: Record<string, LucideIcon> = {
  alert: AlertCircle,
  search: Search,
  people: Users,
  lock: Lock,
};

type StateSurfaceProps = {
  size?: "page" | "inline";
  title: string;
  explanation: string;
  icon?: keyof typeof ICONS;
  actions?: React.ReactNode;
  note?: React.ReactNode;
  className?: string;
};

// One state family (P-21, P-22, P-23): a title, a cause and one exit. Page size
// carries the display heading; inline stays inside a panel and demotes its
// heading so the page keeps its own h1.
export function StateSurface({
  size = "inline",
  title,
  explanation,
  icon,
  actions,
  note,
  className,
}: StateSurfaceProps) {
  const Icon = icon ? ICONS[icon] : undefined;
  const Heading = size === "page" ? "h1" : "h2";

  return (
    <div className={cn(surfaceVariants({ size }), className)} data-size={size}>
      {Icon ? (
        <span
          aria-hidden="true"
          className="mb-4 inline-flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground"
        >
          <Icon className="size-5" />
        </span>
      ) : null}
      <Heading
        className={cn(
          "text-balance font-semibold text-foreground",
          size === "page"
            ? "text-[34px] leading-[44px]"
            : "text-[22px] leading-[30px]",
        )}
      >
        {title}
      </Heading>
      <p className="mt-2 max-w-prose text-pretty text-base leading-[1.65] text-muted-foreground">
        {explanation}
      </p>
      {actions ? (
        <div className="mt-6 flex w-full flex-col items-stretch justify-center gap-2 sm:w-auto sm:flex-row sm:items-center">
          {actions}
        </div>
      ) : null}
      {note ? (
        <p className="mt-4 text-[13px] leading-5 text-muted-foreground">
          {note}
        </p>
      ) : null}
    </div>
  );
}
