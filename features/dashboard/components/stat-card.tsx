import Link from "next/link";
import { useTranslations } from "next-intl";

type StatCardProps = {
  href: string;
  count: number;
  label: string;
  total: number;
};

// One count: the whole card is the anchor into the matching filtered queue.
// `data-stat-card` is the focus target the freshness refresh restores.
export function StatCard({ href, count, label, total }: StatCardProps) {
  const t = useTranslations("Dashboard.counts");
  const totalLine = t("ofTotal", { total });

  return (
    <Link
      href={href}
      data-stat-card
      className="flex min-h-24 flex-col justify-between gap-1 rounded-xl border border-border bg-card p-4 transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <span className="text-[22px] leading-[30px] font-semibold text-foreground tabular-nums">
        {count}
      </span>
      <span className="text-[13px] leading-5 font-medium text-foreground">
        {label}
      </span>
      <span className="text-[13px] leading-5 text-muted-foreground">
        {totalLine}
      </span>
    </Link>
  );
}
