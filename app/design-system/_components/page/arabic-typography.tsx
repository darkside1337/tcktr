import { DirectionProvider } from "@base-ui/react/direction-provider";
import { cn } from "cn";
import type { ReactNode } from "react";

import { CAP, PANEL } from "@/app/design-system/_components/vocabulary";

type RoleSample = {
  role: string;
  className: string;
  leading: string;
  sample: ReactNode;
};

// Hard-coded samples, deliberately outside the message catalog: this specimen
// shows Arabic typography, not product copy.
const ROLE_SAMPLES: RoleSample[] = [
  {
    role: "Display",
    className: "text-[34px] font-semibold",
    leading: "--arabic-leading-display",
    sample: "لا وصول إلى هذه المؤسسة",
  },
  {
    role: "Heading",
    className: "text-[22px] font-semibold",
    leading: "--arabic-leading-heading",
    sample: "قائمة الانتظار",
  },
  {
    role: "Subheading",
    className: "text-lg font-semibold",
    leading: "--arabic-leading-body",
    sample: "تم رفض الوصول",
  },
  {
    role: "Lead",
    className: "text-[19px]",
    leading: "--arabic-leading-lead",
    sample: "ضوء النهار الباهت",
  },
  {
    role: "Body",
    className: "text-base",
    leading: "--arabic-leading-body",
    sample: <>فشل التصدير عند 80٪ أثناء الرفع (export failed).</>,
  },
  {
    role: "UI",
    className: "text-base",
    leading: "--arabic-leading-body",
    sample: (
      <>
        <bdi dir="ltr">TCK-123</bdi> ·{" "}
        <bdi dir="ltr">support@tcktr.example</bdi>
      </>
    ),
  },
  {
    role: "Caption",
    className: "text-[13px]",
    leading: "--arabic-leading-caption",
    sample: "قبل 12 دقيقة · آخر تحديث 09:41",
  },
  {
    role: "Label",
    className: "text-[13px] font-medium",
    leading: "--arabic-leading-body",
    sample: "المُكلَّف",
  },
];

const ROW_SPECIMENS = [
  {
    row: "queue",
    height: 56,
    label: "قائمة الانتظار",
    token: "TCK-245",
    count: "12",
  },
  {
    row: "nav",
    height: 36,
    label: "لوحة المعلومات",
    token: "Main",
    count: "4",
  },
  {
    row: "admin",
    height: 64,
    label: "سجل التدقيق",
    token: "admin@tcktr.example",
    count: "128",
  },
] as const;

export function ArabicTypography() {
  return (
    <div
      data-specimen="arabic-typography"
      lang="ar"
      dir="rtl"
      style={{ fontFamily: "var(--font-app-sans)" }}
      className={cn(PANEL, "mt-6 overflow-hidden")}
    >
      <DirectionProvider direction="rtl">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border px-4 py-3">
          <p
            lang="en"
            dir="ltr"
            className={cn(CAP, "font-medium text-foreground")}
          >
            Arabic typography specimen
          </p>
          <p lang="en" dir="ltr" className={CAP}>
            lang=&quot;ar&quot; · dir=&quot;rtl&quot; · IBM Plex Sans Arabic
          </p>
        </div>

        <div className="divide-y divide-border">
          {ROLE_SAMPLES.map(({ role, className, leading, sample }) => (
            <div
              key={role}
              className="grid gap-1 px-4 py-3 sm:grid-cols-[120px_minmax(0,1fr)] sm:items-baseline sm:gap-4"
            >
              <p lang="en" dir="ltr" className={cn(CAP, "font-mono")}>
                {role}
              </p>
              <p
                data-type-role={role}
                className={cn("min-w-0 text-foreground", className)}
                style={{ lineHeight: `var(${leading})` }}
              >
                {sample}
              </p>
            </div>
          ))}
        </div>

        <div className="border-t border-border px-4 py-3">
          <p lang="en" dir="ltr" className={cn(CAP, "mb-2")}>
            Fixed-height rows
          </p>
          <div className="overflow-hidden rounded-lg border border-border">
            {ROW_SPECIMENS.map(({ row, height, label, token, count }) => (
              <div
                key={row}
                data-specimen-row={row}
                data-row-height={height}
                style={{ height }}
                className="flex items-center justify-between gap-3 overflow-hidden border-b border-border px-3 last:border-b-0"
              >
                <span className="min-w-0 truncate text-base">{label}</span>
                <span className="flex shrink-0 items-center gap-2 text-[13px] leading-5">
                  <bdi dir="ltr" className="font-mono">
                    {token}
                  </bdi>
                  <span className="tabular-nums text-muted-foreground">
                    {count}
                  </span>
                </span>
              </div>
            ))}
          </div>
        </div>
      </DirectionProvider>
    </div>
  );
}
