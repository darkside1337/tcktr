"use client";

import { useEffect } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { InlineNotice } from "@/components/shared/inline-notice";

type JoinedNoticeProps = {
  audience: "customer" | "staff";
  organizationName: string;
};

// The P-06 destination confirmation. It is a client leaf so the page can stay a
// Server Component, and it strips the query flag after the first render while
// preserving the list's filters.
export function JoinedNotice({
  audience,
  organizationName,
}: JoinedNoticeProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const joined = searchParams.get("joined") === "1";

  useEffect(() => {
    if (!joined) return;

    const params = new URLSearchParams(searchParams.toString());
    params.delete("joined");
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname);
  }, [joined, pathname, router, searchParams]);

  if (!joined) return null;

  return (
    <InlineNotice tone="success" title={`You've joined ${organizationName}`}>
      {audience === "customer"
        ? "Your requests are now available."
        : "You can start working the queue."}
    </InlineNotice>
  );
}
