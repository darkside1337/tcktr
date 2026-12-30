import { WorkspaceNewTicketPage } from "@/app/_workspace/new-ticket-page";

export const dynamic = "force-dynamic";

type PageProps = {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function Page(props: PageProps) {
  return <WorkspaceNewTicketPage mode="demo" {...props} />;
}
