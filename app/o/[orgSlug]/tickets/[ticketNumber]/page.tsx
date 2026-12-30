import { WorkspaceTicketDetailPage } from "@/app/_workspace/ticket-detail-page";

export const dynamic = "force-dynamic";

type PageProps = {
  params: Promise<{ orgSlug: string; ticketNumber: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function Page(props: PageProps) {
  return <WorkspaceTicketDetailPage mode="real" {...props} />;
}
