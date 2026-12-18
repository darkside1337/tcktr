import Link from "next/link";
import { StateSurface } from "../../../components/shared/state-surface";
import { buttonVariants } from "../../../components/ui/button";

type MembersFailureProps = {
  retryHref: string;
};

export function MembersFailure({ retryHref }: MembersFailureProps) {
  return (
    <div className="flex min-h-[336px] flex-1 items-center justify-center p-4">
      <StateSurface
        size="inline"
        icon="alert"
        title="Members could not be loaded"
        explanation="Nothing has changed. Your search and filters are still applied."
        actions={
          <Link href={retryHref} className={buttonVariants()}>
            Try again
          </Link>
        }
      />
    </div>
  );
}
