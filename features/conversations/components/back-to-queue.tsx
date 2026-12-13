import Link from "next/link";
import { ArrowLeft } from "lucide-react";

// P-10's single back affordance. The page decides the target: the queue URL
// carried in `from` when it is a same-organisation queue path, otherwise the
// bare queue.
export function BackToQueue({ href }: { href: string }) {
  return (
    <Link
      href={href}
      className="inline-flex h-9 w-fit items-center gap-2 rounded-full px-2 text-[13px] leading-5 font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [@media(pointer:coarse)]:h-11"
    >
      <ArrowLeft aria-hidden="true" className="size-4" />
      Back to queue
    </Link>
  );
}
