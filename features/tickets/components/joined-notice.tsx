"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { InlineNotice } from "@/components/shared/inline-notice";
import { isolateAuto } from "@/lib/i18n/bidi";
import { directionForIntlLocale } from "@/lib/i18n/locale";

type JoinedNoticeProps = {
  audience: "customer" | "staff";
  organizationName: string;
};

// The P-06 destination confirmation. It is a client leaf so the page can stay a
// Server Component, and it strips the query flag after the first render while
// preserving the list's filters.
export function JoinedNotice({
  audience,
  organizationName: rawOrganizationName,
}: JoinedNoticeProps) {
  const t = useTranslations("Tickets.joined");
  const rtl = directionForIntlLocale(useLocale()) === "rtl";
  const organizationName = rtl
    ? isolateAuto(rawOrganizationName)
    : rawOrganizationName;
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [joined] = useState(() => searchParams.get("joined") === "1");
  const [dismissed, setDismissed] = useState(false);
  const cleanedQuery = useRef<string | null>(null);

  useEffect(() => {
    if (!joined || cleanedQuery.current !== null) return;

    const params = new URLSearchParams(searchParams.toString());
    params.delete("joined");
    const query = params.toString();
    cleanedQuery.current = query;

    // A router navigation would refetch the dynamic list, so the flag is
    // stripped in place instead.
    window.history.replaceState(
      null,
      "",
      query ? `${pathname}?${query}` : pathname,
    );
  }, [joined, pathname, searchParams]);

  // Once the flag is stripped, any later filter navigation means the
  // confirmation has served its purpose and must not follow the filters.
  useEffect(() => {
    if (!joined || cleanedQuery.current === null) return;

    const params = new URLSearchParams(searchParams.toString());
    params.delete("joined");
    if (params.toString() !== cleanedQuery.current) setDismissed(true);
  }, [joined, searchParams]);

  if (!joined || dismissed) return null;

  return (
    <InlineNotice tone="success" title={t("title", { organizationName })}>
      {audience === "customer" ? t("customerBody") : t("staffBody")}
    </InlineNotice>
  );
}
