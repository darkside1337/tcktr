import { requireCustomerPage } from "@/app/o/[orgSlug]/tickets/require-customer";
import { BackToRequests } from "@/features/tickets/components/back-to-requests";
import { CreateTicketForm } from "@/features/tickets/components/create-ticket-form";
import { RequestHead } from "@/features/tickets/components/request-head";

export const dynamic = "force-dynamic";

type NewTicketPageProps = {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function NewTicketPage({
  params,
  searchParams,
}: NewTicketPageProps) {
  const [{ orgSlug }, rawSearchParams] = await Promise.all([
    params,
    searchParams,
  ]);

  const { claims, organization } = await requireCustomerPage(
    orgSlug,
    "/new",
    rawSearchParams,
  );

  // One key per rendered form; the action reads it from the hidden input so a
  // duplicate submit and a replay resolve to the original ticket.
  const idempotencyKey = crypto.randomUUID();

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-6 p-4 pt-8 md:gap-8 md:px-0 md:py-8">
      <BackToRequests organizationSlug={organization.slug} />

      <RequestHead />

      <CreateTicketForm
        organizationSlug={organization.slug}
        idempotencyKey={idempotencyKey}
        viewerId={claims.sub}
      />
    </div>
  );
}
