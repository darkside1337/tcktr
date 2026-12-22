import Link from "next/link";
import { useTranslations } from "next-intl";
import { StateSurface } from "@/components/shared/state-surface";
import { buttonVariants } from "@/components/ui/button";

type MembersFailureProps = {
  retryHref: string;
};

export function MembersFailure({ retryHref }: MembersFailureProps) {
  const t = useTranslations("Members.failure");
  const tActions = useTranslations("Common.actions");

  return (
    <div className="flex min-h-[336px] flex-1 items-center justify-center p-4">
      <StateSurface
        size="inline"
        icon="alert"
        title={t("title")}
        explanation={t("description")}
        actions={
          <Link href={retryHref} className={buttonVariants()}>
            {tActions("tryAgain")}
          </Link>
        }
      />
    </div>
  );
}
