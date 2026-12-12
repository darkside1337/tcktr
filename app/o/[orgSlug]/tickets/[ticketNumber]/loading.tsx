import { RequestDetailLoading } from "../../../../../features/tickets/components/request-detail-loading";

export default function Loading() {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-6 p-4 pt-8 md:gap-8 md:px-0 md:py-8">
      <RequestDetailLoading />
    </div>
  );
}
