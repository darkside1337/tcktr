import { WorkspaceInvitationsPage } from "@/app/_workspace/invitations-page";

export const dynamic = "force-dynamic";

type PageProps = {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function Page(props: PageProps) {
  return <WorkspaceInvitationsPage mode="real" {...props} />;
}
